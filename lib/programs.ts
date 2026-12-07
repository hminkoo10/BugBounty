import type { PoolClient } from "pg";
import { z } from "zod";
import { HttpError } from "./http";

export const programFields = `
  id, slug, name, summary, policy, scope, status,
  policy_version AS "policyVersion", updated_at AS "updatedAt", reward_schedule AS "rewardSchedule"
`;

const slugSchema = z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const rewardAmount = z.number().int().min(0).max(100_000_000);
const rewardRange = z.strictObject({ min: rewardAmount, max: rewardAmount })
  .refine((range) => range.min <= range.max).nullable();
const rewardSchedule = z.strictObject({
  info: rewardRange, low: rewardRange, medium: rewardRange, high: rewardRange, critical: rewardRange,
});

export const programInput = z.strictObject({
  slug: slugSchema,
  name: z.string().trim().min(2).max(100),
  summary: z.string().trim().min(2).max(300),
  policy: z.string().trim().min(2).max(20_000),
  scope: z.array(z.string().trim().min(1).max(255)).min(1).max(30),
  status: z.enum(["draft", "open", "closed"]),
  rewardSchedule: rewardSchedule.optional(),
});

export function programSlug(value: string) {
  if (!slugSchema.safeParse(value).success) throw new HttpError(404, "프로그램을 찾을 수 없습니다.");
  return value;
}

export async function snapshotProgram(client: PoolClient, id: string) {
  await client.query(`
    INSERT INTO program_versions (program_id, version, name, summary, policy, scope, reward_schedule)
    SELECT id, policy_version, name, summary, policy, scope, reward_schedule FROM programs WHERE id = $1
  `, [id]);
}
