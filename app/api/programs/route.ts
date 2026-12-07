import { audit } from "@/lib/audit";
import { query, withTransaction } from "@/lib/db";
import { actorFor, api, HttpError, json, readJson } from "@/lib/http";
import { programFields, programInput, snapshotProgram } from "@/lib/programs";
import { emptyRewardSchedule } from "@/lib/severity";

export async function GET(request: Request) {
  return api(async () => {
    const manage = new URL(request.url).searchParams.get("manage") === "1";
    if (manage) await actorFor(undefined, ["admin"]);
    const result = await query(`
      SELECT ${programFields}
      FROM programs
      WHERE $1 OR status <> 'draft'
      ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, name, id
    `, [manage]);
    return json({ programs: result.rows });
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const actor = await actorFor(request, ["admin"]);
    const input = await readJson(request, programInput);
    const program = await withTransaction(async (client) => {
      const result = await client.query(`
        INSERT INTO programs (slug, name, summary, policy, scope, status, reward_schedule)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (slug) DO NOTHING
        RETURNING ${programFields}
      `, [input.slug, input.name, input.summary, input.policy, [...new Set(input.scope)], input.status,
        JSON.stringify(input.rewardSchedule ?? emptyRewardSchedule)]);
      const created = result.rows[0];
      if (!created) throw new HttpError(409, "이미 사용 중인 프로그램 주소입니다.");
      await snapshotProgram(client, created.id);
      await audit(client, actor.id, "program.created", created.id, { status: input.status });
      return created;
    });
    return json({ program }, 201);
  });
}
