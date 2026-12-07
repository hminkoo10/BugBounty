import { z } from "zod";
import { audit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { actorFor, api, HttpError, json, readJson, triageRoles, uuid } from "@/lib/http";
import { requireReport } from "@/lib/reports";

const proposal = z.strictObject({
  amount: z.number().int().min(1).max(100_000_000),
  reason: z.string().trim().min(2).max(2_000),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const actor = await actorFor(request, triageRoles);
    const id = uuid((await context.params).id);
    const input = await readJson(request, proposal);
    const payout = await withTransaction(async (client) => {
      const report = await requireReport(actor, id, client);
      if (!["accepted", "resolved"].includes(report.status)) {
        throw new HttpError(409, "유효 또는 해결 상태인 제보에 보상을 제안할 수 있습니다.");
      }
      const result = await client.query(`
        INSERT INTO payouts (report_id, amount, reason, proposed_by)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (report_id) WHERE status <> 'rejected' DO NOTHING
        RETURNING id, amount, status, reason
      `, [id, input.amount, input.reason, actor.id]);
      const created = result.rows[0];
      if (!created) throw new HttpError(409, "이미 처리 중이거나 지급한 보상이 있습니다.");
      await audit(client, actor.id, "payout.proposed", created.id, { reportId: id, amount: input.amount, currency: "KRW" });
      return created;
    });
    return json({ payout }, 201);
  });
}
