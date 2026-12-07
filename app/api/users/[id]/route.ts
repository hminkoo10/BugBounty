import { z } from "zod";
import { audit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { actorFor, api, HttpError, json, readJson, uuid } from "@/lib/http";
import { lockUser, userFields } from "@/lib/users";

type Context = { params: Promise<{ id: string }> };

const userInput = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  role: z.enum(["researcher", "triage", "finance", "admin"]).optional(),
  verifyEmail: z.literal(true).optional(),
  suspended: z.boolean().optional(),
  suspendedReason: z.string().trim().max(500).optional(),
}).strict().refine((input) => Object.keys(input).length > 0);

const selfMessage = "본인 계정은 여기서 바꿀 수 없습니다.";

export async function PATCH(request: Request, context: Context) {
  return api(async () => {
    const actor = await actorFor(request, ["admin"]);
    const id = uuid((await context.params).id);
    const input = await readJson(request, userInput);
    const user = await withTransaction(async (client) => {
      const target = await lockUser(client, actor.id, id);
      if (id === actor.id && (input.role !== undefined || input.suspended !== undefined)) {
        throw new HttpError(403, selfMessage);
      }
      const suspended = input.suspended ?? Boolean(target.suspended_at);
      if (input.suspended === undefined && !suspended && input.suspendedReason) {
        throw new HttpError(400, "정지된 계정에만 정지 사유를 입력할 수 있습니다.");
      }
      const reason = !suspended ? null
        : input.suspendedReason === undefined ? target.suspended_reason : input.suspendedReason || null;
      const fields: string[] = [];
      if (input.displayName !== undefined && input.displayName !== target.display_name) fields.push("displayName");
      if (input.role !== undefined && input.role !== target.role) fields.push("role");
      if (input.verifyEmail && !target.email_verified_at) fields.push("verifyEmail");
      if (suspended !== Boolean(target.suspended_at)) fields.push("suspended");
      if (reason !== target.suspended_reason) fields.push("suspendedReason");

      await client.query(`
        UPDATE users SET display_name = coalesce($2, display_name), role = coalesce($3, role),
          email_verified_at = CASE WHEN $4 THEN coalesce(email_verified_at, now()) ELSE email_verified_at END,
          suspended_at = CASE WHEN $5 THEN coalesce(suspended_at, now()) ELSE NULL END,
          suspended_reason = $6
        WHERE id = $1
      `, [id, input.displayName, input.role, input.verifyEmail ?? false, suspended, reason]);
      if (input.suspended === true || fields.includes("role")) {
        await client.query("DELETE FROM auth_sessions WHERE user_id = $1", [id]);
      }
      if (input.suspended === true) await client.query("DELETE FROM auth_tokens WHERE user_id = $1", [id]);
      await audit(client, actor.id, "user.updated", id, {
        fields,
        ...(fields.includes("role") ? { role: input.role } : {}),
        ...(fields.includes("suspended") ? { suspended } : {}),
      });
      const result = await client.query(`SELECT ${userFields} FROM users u WHERE u.id = $2`, [actor.id, id]);
      return result.rows[0];
    });
    return json({ user });
  });
}

export async function DELETE(request: Request, context: Context) {
  return api(async () => {
    const actor = await actorFor(request, ["admin"]);
    const id = uuid((await context.params).id);
    const mode = await withTransaction(async (client) => {
      await lockUser(client, actor.id, id);
      if (id === actor.id) throw new HttpError(403, selfMessage);
      const { rows } = await client.query<{ referenced: boolean }>(`
        SELECT EXISTS (SELECT 1 FROM reports WHERE reporter_id = $1 OR assignee_id = $1)
          OR EXISTS (SELECT 1 FROM report_comments WHERE author_id = $1)
          OR EXISTS (SELECT 1 FROM report_attachments WHERE author_id = $1)
          OR EXISTS (SELECT 1 FROM payouts WHERE proposed_by = $1 OR approved_by = $1)
          OR EXISTS (SELECT 1 FROM audit_events WHERE actor_id = $1) AS referenced
      `, [id]);
      const mode = rows[0].referenced ? "anonymized" : "removed";
      if (mode === "removed") {
        await client.query("DELETE FROM users WHERE id = $1", [id]);
      } else {
        await client.query(`
          UPDATE users SET email = 'deleted-' || id::text || '@deleted.invalid',
            display_name = '삭제된 사용자', password_hash = 'deleted', email_verified_at = NULL,
            suspended_at = NULL, suspended_reason = NULL, deleted_at = now(), role = 'researcher'
          WHERE id = $1
        `, [id]);
        await client.query("DELETE FROM auth_sessions WHERE user_id = $1", [id]);
        await client.query("DELETE FROM auth_tokens WHERE user_id = $1", [id]);
        await client.query("UPDATE reports SET assignee_id = NULL WHERE assignee_id = $1", [id]);
      }
      await audit(client, actor.id, "user.deleted", id, { mode });
      return mode;
    });
    return json({ ok: true, mode });
  });
}
