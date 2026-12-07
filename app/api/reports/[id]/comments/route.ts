import { z } from "zod";
import { audit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { actorFor, api, HttpError, json, readJson, uuid } from "@/lib/http";
import { canTriage, requireReport } from "@/lib/reports";

const commentInput = z.strictObject({ body: z.string().trim().min(1).max(12_000), internal: z.boolean().default(false) });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const actor = await actorFor(request);
    const id = uuid((await context.params).id);
    const input = await readJson(request, commentInput);
    if (input.internal && !canTriage(actor)) throw new HttpError(403, "내부 메모 작성 권한이 없습니다.");
    const comment = await withTransaction(async (client) => {
      const report = await requireReport(actor, id, client);
      const count = await client.query(`
        SELECT 1 FROM report_comments WHERE report_id = $1 AND author_id = $2
          AND created_at > now() - interval '1 hour' OFFSET 29 LIMIT 1
      `, [id, actor.id]);
      if (count.rowCount) throw new HttpError(429, "답변이 너무 많습니다. 잠시 후 다시 시도해 주세요.");
      const created = (await client.query(`
        INSERT INTO report_comments (report_id, author_id, body, internal) VALUES ($1, $2, $3, $4)
        RETURNING id, body, internal, created_at AS "createdAt"
      `, [id, actor.id, input.body, input.internal])).rows[0];
      const suppliedInfo = report.status === "needs_info" && actor.id === report.reporterId && !input.internal;
      if (!input.internal) {
        await client.query("UPDATE reports SET status = $2, updated_at = now() WHERE id = $1", [id, suppliedInfo ? "in_review" : report.status]);
      }
      if (suppliedInfo) await audit(client, actor.id, "report.info_supplied", id);
      if (input.internal) await audit(client, actor.id, "report.internal_note_added", id);
      return { ...created, authorName: actor.displayName };
    });
    return json({ comment }, 201);
  });
}
