import { query } from "@/lib/db";
import { actorFor, api, financeRoles, json } from "@/lib/http";
import { pageOffset } from "@/lib/reports";

export async function GET(request: Request) {
  return api(async () => {
    await actorFor(undefined, financeRoles);
    const { page, offset } = pageOffset(request);
    const result = await query(`
      SELECT p.id, p.report_id AS "reportId", r.title AS "reportTitle",
             u.display_name AS "recipientName", p.amount, p.reason, p.status, p.reference,
             p.created_at AS "createdAt", p.updated_at AS "updatedAt", p.approved_at AS "approvedAt",
             p.approved_by AS "approvedById", a.display_name AS "approvedByName", p.paid_at AS "paidAt"
      FROM payouts p JOIN reports r ON r.id = p.report_id JOIN users u ON u.id = r.reporter_id
      LEFT JOIN users a ON a.id = p.approved_by
      ORDER BY p.updated_at DESC, p.id LIMIT 51 OFFSET $1
    `, [offset]);
    return json({ payouts: result.rows.slice(0, 50), nextPage: result.rows.length > 50 ? page + 1 : null });
  });
}
