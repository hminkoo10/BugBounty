import { z } from "zod";
import { audit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { actorFor, api, financeRoles, HttpError, json, readJson, uuid } from "@/lib/http";

const payoutAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("approve") }),
  z.strictObject({ action: z.literal("reject") }),
  z.strictObject({ action: z.literal("record_paid"), reference: z.string().trim().max(120).optional() }),
]);

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const actor = await actorFor(request, financeRoles);
    const id = uuid((await context.params).id);
    const input = await readJson(request, payoutAction);
    const payout = await withTransaction(async (client) => {
      const report = (await client.query(`
        SELECT r.id, r.status FROM reports r JOIN payouts p ON p.report_id = r.id
        WHERE p.id = $1 FOR UPDATE OF r
      `, [id])).rows[0];
      if (!report) throw new HttpError(404, "보상 기록을 찾을 수 없습니다.");
      const before = (await client.query("SELECT status, approved_by, amount FROM payouts WHERE id = $1 FOR UPDATE", [id])).rows[0];
      const expected = input.action === "record_paid" ? "approved" : "proposed";
      if (before.status !== expected) throw new HttpError(409, "이미 처리되었거나 현재 상태에서 할 수 없는 작업입니다.");

      if (input.action === "record_paid" && before.approved_by !== actor.id) {
        throw new HttpError(403, "이 보상을 승인한 담당자만 지급 완료를 기록할 수 있습니다.");
      }
      if (input.action === "approve" && !["accepted", "resolved"].includes(report.status)) {
        throw new HttpError(409, "이 제보의 현재 상태에서는 보상을 승인할 수 없습니다.");
      }

      const status = { approve: "approved", reject: "rejected", record_paid: "paid" }[input.action];
      const reference = input.action === "record_paid" ? input.reference || null : null;
      const result = await client.query(`
        UPDATE payouts SET status = $2, updated_at = now(),
          approved_by = CASE WHEN $2 = 'approved' THEN $3::uuid ELSE approved_by END,
          approved_at = CASE WHEN $2 = 'approved' THEN now() ELSE approved_at END,
          paid_at = CASE WHEN $2 = 'paid' THEN now() ELSE paid_at END,
          reference = $4
        WHERE id = $1
        RETURNING id, amount, status, reason, approved_at AS "approvedAt", paid_at AS "paidAt", reference
      `, [id, status, actor.id, reference]);
      await audit(client, actor.id, `payout.${status}`, id, {
        reportId: report.id, amount: before.amount, currency: "KRW", hasReference: Boolean(reference),
      });
      return result.rows[0];
    });
    return json({ payout });
  });
}
