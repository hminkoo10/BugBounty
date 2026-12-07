import { z } from "zod";
import { audit } from "@/lib/audit";
import { cvssBaseScore, cvssVector, parseCvssVector } from "@/lib/cvss";
import { query, withTransaction } from "@/lib/db";
import { actorFor, api, HttpError, json, readJson } from "@/lib/http";
import { programSlug } from "@/lib/programs";
import { canTriage, pageOffset, reportJoins, reportSelect } from "@/lib/reports";

const reportInput = z.strictObject({
  programSlug: z.string().max(80),
  title: z.string().trim().min(4).max(160),
  body: z.string().trim().min(10).max(20_000),
  asset: z.string().trim().min(1).max(255),
  selfVector: z.string().min(1).max(100),
  selfRationale: z.string().trim().min(1).max(2_000).optional(),
});

export async function GET(request: Request) {
  return api(async () => {
    const actor = await actorFor();
    const { page, offset } = pageOffset(request);
    const result = await query(`
      SELECT ${reportSelect}
      ${reportJoins}
      WHERE $1 OR r.reporter_id = $2
      ORDER BY r.updated_at DESC, r.id
      LIMIT 51 OFFSET $3
    `, [canTriage(actor), actor.id, offset]);
    return json({ reports: result.rows.slice(0, 50), nextPage: result.rows.length > 50 ? page + 1 : null });
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const actor = await actorFor(request);
    const input = await readJson(request, reportInput);
    const slug = programSlug(input.programSlug);
    const selection = parseCvssVector(input.selfVector);
    const vector = selection ? cvssVector(selection) : null;
    const score = vector ? cvssBaseScore(vector) : null;
    if (score === null) throw new HttpError(400, "자체 평가 항목 8개를 모두 선택해 주세요.");
    const report = await withTransaction(async (client) => {
      await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [actor.id]);
      const limit = await client.query(`
        SELECT 1 FROM reports WHERE reporter_id = $1 AND created_at > now() - interval '1 hour'
        OFFSET 9 LIMIT 1
      `, [actor.id]);
      if (limit.rowCount) throw new HttpError(429, "제보가 너무 많습니다. 한 시간 뒤에 다시 시도해 주세요.");
      const program = (await client.query(`
        SELECT id, status, scope, policy_version FROM programs WHERE slug = $1 FOR SHARE
      `, [slug])).rows[0];
      if (!program || program.status === "draft") throw new HttpError(404, "프로그램을 찾을 수 없습니다.");
      if (program.status !== "open") throw new HttpError(409, "이 프로그램의 제보 접수가 종료되었습니다.");
      if (!program.scope.includes(input.asset)) throw new HttpError(400, "프로그램의 대상 자산을 선택해 주세요.");
      const created = (await client.query(`
        INSERT INTO reports (program_id, policy_version, reporter_id, title, body, asset, self_score, self_rationale, self_vector)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id
      `, [program.id, program.policy_version, actor.id, input.title, input.body, input.asset,
        Math.round(score * 10), input.selfRationale ?? null, vector])).rows[0];
      await audit(client, actor.id, "report.submitted", created.id, { policyVersion: program.policy_version });
      return created;
    });
    return json({ report }, 201);
  });
}
