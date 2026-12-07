import type { PoolClient } from "pg";
import type { Role } from "./auth";
import { HttpError } from "./http";

export const userFields = `
  u.id, u.email, u.display_name AS "displayName", u.role,
  u.email_verified_at IS NOT NULL AS "emailVerified",
  u.suspended_at IS NOT NULL AS suspended, u.suspended_reason AS "suspendedReason",
  u.suspended_at AS "suspendedAt", u.created_at AS "createdAt",
  (SELECT count(*)::integer FROM reports r WHERE r.reporter_id = u.id) AS "reportCount",
  u.id = $1::uuid AS "isSelf"
`;

type LockedUser = {
  id: string;
  display_name: string;
  role: Role;
  email_verified_at: Date | null;
  suspended_at: Date | null;
  suspended_reason: string | null;
  deleted_at: Date | null;
};

export async function lockUser(client: PoolClient, actorId: string, targetId: string) {
  const { rows } = await client.query<LockedUser>(`
    SELECT id, display_name, role, email_verified_at, suspended_at, suspended_reason, deleted_at
    FROM users WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE
  `, [[actorId, targetId]]);
  const actor = rows.find((user) => user.id === actorId);
  if (!actor || actor.role !== "admin" || !actor.email_verified_at || actor.suspended_at || actor.deleted_at) {
    throw new HttpError(403, "이 작업에 필요한 권한이 없습니다.");
  }
  const target = rows.find((user) => user.id === targetId);
  if (!target || target.deleted_at) throw new HttpError(404, "사용자를 찾을 수 없습니다.");
  return target;
}
