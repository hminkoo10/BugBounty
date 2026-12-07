import type { PoolClient } from "pg";

export async function audit(
  client: PoolClient,
  actorId: string,
  action: string,
  subjectId: string,
  details: Record<string, unknown> = {},
) {
  await client.query(
    "INSERT INTO audit_events (actor_id, action, subject_id, details) VALUES ($1, $2, $3, $4)",
    [actorId, action, subjectId, JSON.stringify(details)],
  );
}
