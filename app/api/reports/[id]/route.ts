import { z } from "zod";
import { audit } from "@/lib/audit";
import { query, withTransaction } from "@/lib/db";
import { actorFor, api, HttpError, json, readJson, triageRoles, uuid } from "@/lib/http";
import {
  canTriage, reportJoins, reportSelect, reportSeverity, reportStatus, reportTransitions, requireReport, severityRequired,
} from "@/lib/reports";
import { severityForScore } from "@/lib/severity";

type Context = { params: Promise<{ id: string }> };

const reportUpdate = z.strictObject({
  status: reportStatus.optional(),
  severity: reportSeverity.nullable().optional(),
  assignToSelf: z.literal(true).optional(),
}).refine((value) => Object.keys(value).length > 0);

export async function GET(_request: Request, context: Context) {
  return api(async () => {
    const actor = await actorFor();
    const id = uuid((await context.params).id);
    const access = await requireReport(actor, id);
    const staff = canTriage(actor);
    const [details, comments, attachments, payouts] = await Promise.all([
      query(`
        SELECT ${reportSelect}, r.body, r.asset, r.policy_version AS "policyVersion",
               r.self_score AS "selfScore", r.self_rationale AS "selfRationale", r.self_vector AS "selfVector",
               r.assignee_id AS "assigneeId", v.reward_schedule AS "rewardSchedule"
        ${reportJoins} WHERE r.id = $1
      `, [id]),
      query(`
        SELECT c.id, u.display_name AS "authorName", c.body, c.internal, c.created_at AS "createdAt",
               c.author_id <> $3 AS "fromStaff"
        FROM report_comments c JOIN users u ON u.id = c.author_id
        WHERE c.report_id = $1 AND ($2 OR NOT c.internal)
        ORDER BY c.created_at, c.id
      `, [id, staff, access.reporterId]),
      query(`
        SELECT id, name, content_type AS "contentType", octet_length(data) AS size
        FROM report_attachments WHERE report_id = $1 ORDER BY created_at, id
      `, [id]),
      query(`
        SELECT id, amount, status, reason, approved_at AS "approvedAt", paid_at AS "paidAt"
        FROM payouts WHERE report_id = $1 AND ($2 OR status IN ('approved', 'paid'))
        ORDER BY created_at DESC, id LIMIT 1
      `, [id, staff]),
    ]);
    const detail = details.rows[0];
    return json({
      report: {
        ...detail,
        selfSeverity: detail.selfScore === null ? null : severityForScore(detail.selfScore),
        selfCvss: detail.selfVector ? detail.selfScore / 10 : null,
        allowedStatuses: staff ? reportTransitions[access.status] : [],
      },
      comments: comments.rows,
      attachments: attachments.rows,
      payout: payouts.rows[0] ?? null,
    });
  });
}

export async function PATCH(request: Request, context: Context) {
  return api(async () => {
    const actor = await actorFor(request, triageRoles);
    const id = uuid((await context.params).id);
    const input = await readJson(request, reportUpdate);
    const report = await withTransaction(async (client) => {
      const before = await requireReport(actor, id, client);
      const status = input.status ?? before.status;
      if (status !== before.status && !reportTransitions[before.status].includes(status)) {
        throw new HttpError(409, "현재 상태에서는 해당 상태로 바꿀 수 없습니다.");
      }
      if (status !== before.status && !["accepted", "resolved", "closed"].includes(status)) {
        const payout = await client.query("SELECT 1 FROM payouts WHERE report_id = $1 AND status IN ('approved', 'paid')", [id]);
        if (payout.rowCount) throw new HttpError(409, "이미 승인된 보상이 있어 해당 상태로 바꿀 수 없습니다.");
      }
      const severity = input.severity === undefined ? before.severity : input.severity;
      if (severityRequired.includes(status) && !severity) {
        throw new HttpError(400, "유효 또는 수정 완료 상태인 제보에는 심각도를 지정해 주세요.");
      }
      if (status === before.status && severity === before.severity && !input.assignToSelf) {
        // Nothing changed (a repeated save): no write, no audit entry.
        return { id, status, severity };
      }
      const updated = await client.query(`
        UPDATE reports SET status = $2, severity = $3,
          assignee_id = CASE WHEN $4 THEN $5::uuid ELSE assignee_id END, updated_at = now()
        WHERE id = $1
        RETURNING id, status, severity, assignee_id AS "assigneeId", updated_at AS "updatedAt"
      `, [id, status, severity, input.assignToSelf ?? false, actor.id]);
      await audit(client, actor.id, "report.updated", id, {
        fromStatus: before.status, toStatus: status, severity, assignedToSelf: input.assignToSelf ?? false,
      });
      return updated.rows[0];
    });
    return json({ report });
  });
}
