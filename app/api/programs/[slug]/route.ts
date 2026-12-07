import { audit } from "@/lib/audit";
import { query, withTransaction } from "@/lib/db";
import { actorFor, api, HttpError, json, readJson } from "@/lib/http";
import { programFields, programInput, programSlug, snapshotProgram } from "@/lib/programs";

type Context = { params: Promise<{ slug: string }> };

export async function GET(request: Request, context: Context) {
  return api(async () => {
    const slug = programSlug((await context.params).slug);
    const manage = new URL(request.url).searchParams.get("manage") === "1";
    if (manage) await actorFor(undefined, ["admin"]);
    const result = await query(`SELECT ${programFields} FROM programs WHERE slug = $1 AND ($2 OR status <> 'draft')`, [slug, manage]);
    if (!result.rows[0]) throw new HttpError(404, "프로그램을 찾을 수 없습니다.");
    return json({ program: result.rows[0] });
  });
}

export async function PATCH(request: Request, context: Context) {
  return api(async () => {
    const actor = await actorFor(request, ["admin"]);
    const slug = programSlug((await context.params).slug);
    const input = await readJson(request, programInput);
    if (slug !== input.slug) throw new HttpError(400, "프로그램 주소는 생성 후 변경할 수 없습니다.");
    const program = await withTransaction(async (client) => {
      const result = await client.query(`
        UPDATE programs
        SET name = $2, summary = $3, policy = $4, scope = $5, status = $6,
            reward_schedule = COALESCE($7::jsonb, reward_schedule),
            policy_version = policy_version + 1, updated_at = now()
        WHERE slug = $1
        RETURNING ${programFields}
      `, [slug, input.name, input.summary, input.policy, [...new Set(input.scope)], input.status,
        input.rewardSchedule ? JSON.stringify(input.rewardSchedule) : null]);
      const updated = result.rows[0];
      if (!updated) throw new HttpError(404, "프로그램을 찾을 수 없습니다.");
      await snapshotProgram(client, updated.id);
      await audit(client, actor.id, "program.updated", updated.id, {
        status: input.status, policyVersion: updated.policyVersion,
      });
      return updated;
    });
    return json({ program });
  });
}
