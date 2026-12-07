import { z } from "zod";
import { getCurrentUser, isSameOrigin } from "./auth";

export type Actor = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
export type Role = Actor["role"];
export const triageRoles: Role[] = ["triage", "admin"];
export const financeRoles: Role[] = ["finance", "admin"];

export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function api(task: () => Promise<Response>) {
  try {
    return await task();
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    console.error("BugBounty API failed", error instanceof Error ? error.name : "UnknownError");
    return json({ error: "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요." }, 500);
  }
}

export async function actorFor(request?: Request, roles?: Role[]) {
  if (request && !isSameOrigin(request)) throw new HttpError(403, "이 요청은 같은 사이트에서만 보낼 수 있습니다.");
  const actor = await getCurrentUser();
  if (!actor) throw new HttpError(401, "로그인해 주세요.");
  if (!actor.emailVerified) throw new HttpError(403, "이메일 인증을 마쳐 주세요.");
  if (roles && !roles.includes(actor.role)) throw new HttpError(403, "이 작업에 필요한 권한이 없습니다.");
  return actor;
}

export async function readBody(request: Request, maximum: number) {
  const contentLength = Number(request.headers.get("content-length"));
  if (contentLength > maximum) throw new HttpError(413, "요청 크기가 제한을 넘었습니다.");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "요청 내용이 비어 있습니다.");

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximum) {
        await reader.cancel().catch(() => {});
        throw new HttpError(413, "요청 크기가 제한을 넘었습니다.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

export async function readJson<T>(request: Request, schema: z.ZodType<T>) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    throw new HttpError(415, "JSON 요청이 필요합니다.");
  }
  const body = await readBody(request, 128 * 1024);
  let value: unknown;
  try {
    value = JSON.parse(body.toString("utf8"));
  } catch {
    throw new HttpError(400, "요청 형식이 올바르지 않습니다.");
  }
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError(400, "입력값과 글자 수를 확인해 주세요.");
  return result.data;
}

export function uuid(value: string) {
  if (!z.uuid().safeParse(value).success) throw new HttpError(404, "항목을 찾을 수 없습니다.");
  return value;
}
