import type { PoolClient } from "pg";
import { z } from "zod";
import { query } from "./db";
import { type Actor, HttpError, triageRoles } from "./http";

export const reportStatus = z.enum([
  "submitted", "in_review", "needs_info", "accepted", "resolved", "closed", "duplicate", "out_of_scope",
]);
export const reportSeverity = z.enum(["info", "low", "medium", "high", "critical"]);

type ReportStatus = z.infer<typeof reportStatus>;
export const reportTransitions: Record<ReportStatus, ReportStatus[]> = {
  submitted: ["in_review", "needs_info", "accepted", "closed", "duplicate", "out_of_scope"],
  in_review: ["needs_info", "accepted", "closed", "duplicate", "out_of_scope"],
  needs_info: ["in_review", "accepted", "closed", "duplicate", "out_of_scope"],
  accepted: ["in_review", "resolved", "closed"],
  resolved: ["accepted", "closed"],
  closed: ["in_review", "accepted"],
  duplicate: ["in_review", "accepted"],
  out_of_scope: ["in_review", "accepted"],
};

// A valid report keeps a severity: rewards and the reporter's view depend on it.
export const severityRequired: ReportStatus[] = ["accepted", "resolved"];

export const reportSelect = `
  r.id, r.title, v.name AS "programName", r.status, r.severity,
  r.created_at AS "createdAt", r.updated_at AS "updatedAt",
  u.display_name AS "reporterName", a.display_name AS "assigneeName"
`;
export const reportJoins = `
  FROM reports r
  JOIN program_versions v ON v.program_id = r.program_id AND v.version = r.policy_version
  JOIN users u ON u.id = r.reporter_id
  LEFT JOIN users a ON a.id = r.assignee_id
`;

export function canTriage(actor: Actor) {
  return triageRoles.includes(actor.role);
}

export function canReadReport(actor: Actor, ownerId: string) {
  return canTriage(actor) || actor.id === ownerId;
}

type AccessRow = { id: string; reporterId: string; status: ReportStatus; severity: string | null };

export async function requireReport(actor: Actor, id: string, client?: PoolClient) {
  const sql = `
    SELECT id, reporter_id AS "reporterId", status, severity FROM reports WHERE id = $1
    ${client ? "FOR UPDATE" : ""}
  `;
  const result = client ? await client.query<AccessRow>(sql, [id]) : await query<AccessRow>(sql, [id]);
  const report = result.rows[0];
  if (!report || !canReadReport(actor, report.reporterId)) throw new HttpError(404, "제보를 찾을 수 없습니다.");
  return report;
}

export function pageOffset(request: Request) {
  const raw = new URL(request.url).searchParams.get("page") ?? "1";
  const page = Number(raw);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10_000) throw new HttpError(400, "페이지 번호를 확인해 주세요.");
  return { page, offset: (page - 1) * 50 };
}
