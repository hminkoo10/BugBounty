import { z } from "zod";
import { query } from "@/lib/db";
import { actorFor, api, HttpError, json } from "@/lib/http";
import { userFields } from "@/lib/users";

const filters = z.object({
  q: z.string().trim().max(100).default(""),
  status: z.enum(["all", "active", "unverified", "suspended"]).default("all"),
  role: z.enum(["all", "researcher", "triage", "finance", "admin"]).default("all"),
  page: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER).default(1),
});

export async function GET(request: Request) {
  return api(async () => {
    const actor = await actorFor(undefined, ["admin"]);
    const parsed = filters.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) throw new HttpError(400, "검색 조건을 확인해 주세요.");
    const input = parsed.data;
    const pattern = `%${input.q.replace(/[\\%_]/g, "\\$&")}%`;
    const where = `u.deleted_at IS NULL
      AND (u.email ILIKE $2 ESCAPE '\\' OR u.display_name ILIKE $2 ESCAPE '\\')
      AND ($3 = 'all'
        OR ($3 = 'active' AND u.suspended_at IS NULL AND u.email_verified_at IS NOT NULL)
        OR ($3 = 'unverified' AND u.suspended_at IS NULL AND u.email_verified_at IS NULL)
        OR ($3 = 'suspended' AND u.suspended_at IS NOT NULL))
      AND ($4 = 'all' OR u.role = $4)`;
    const params = [actor.id, pattern, input.status, input.role];
    const count = await query<{ total: number }>(`
      SELECT count(*)::integer AS total FROM users u WHERE ${where} AND $1::uuid IS NOT NULL
    `, params);
    const total = count.rows[0].total;
    const pageCount = Math.max(1, Math.ceil(total / 30));
    const page = Math.min(input.page, pageCount);
    const result = await query(`
      SELECT ${userFields} FROM users u WHERE ${where}
      ORDER BY u.created_at DESC, u.id LIMIT 30 OFFSET $5
    `, [...params, (page - 1) * 30]);
    return json({ users: result.rows, page, pageCount, total });
  });
}
