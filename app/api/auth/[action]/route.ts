import { after, NextResponse } from "next/server";
import { z } from "zod";
import {
  getCurrentUser,
  hashToken,
  isSameOrigin,
  isToken,
  newToken,
  readSessionToken,
  readVerificationClaim,
  sessionDuration,
  setSessionCookie,
  setVerificationClaim,
  takeAuthRateLimit,
  verificationDuration,
} from "@/lib/auth";
import { authMailConfigured, sendAuthLink } from "@/lib/auth-mail";
import { hashPassword, verifyPassword } from "@/lib/auth-password";
import { query, withTransaction } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ action: string }> };
type AuthAction = "signup" | "login" | "request-reset" | "reset" | "verify";

const emailSchema = z.string().trim().toLowerCase().email().max(254);
const passwordSchema = z.string().min(12).max(128)
  .refine((value) => Buffer.byteLength(value) <= 512);
const tokenSchema = z.string().refine(isToken);

const signupSchema = z.object({
  email: emailSchema,
  displayName: z.string().trim().min(1).max(80),
  password: passwordSchema,
});

const loginSchema = z.object({ email: emailSchema, password: passwordSchema });
const verifySchema = z.object({ token: tokenSchema });
const resetRequestSchema = z.object({ email: emailSchema });
const resetSchema = z.object({ token: tokenSchema, password: passwordSchema });

function json(body: object, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}

function error(message: string, status: number, headers?: Record<string, string>) {
  return json({ error: message }, status, headers);
}

async function input<T>(request: Request, schema: z.ZodType<T>): Promise<T | null> {
  const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") return null;

  const reader = request.body?.getReader();
  if (!reader) return null;

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.length;
      if (size > 8192) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    const parsed = schema.safeParse(JSON.parse(body + decoder.decode()));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

async function limited(request: Request, action: AuthAction, identity: string) {
  const retry = await takeAuthRateLimit(request, action, identity);
  return retry
    ? error("요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.", 429, { "Retry-After": String(retry) })
    : null;
}

function sendLinkAfterResponse(email: string, purpose: "verify" | "reset", token: string) {
  after(async () => {
    try {
      await sendAuthLink(email, purpose, token);
    } catch {
      console.error(`Could not deliver an auth ${purpose} message.`);
    }
  });
}

async function signup(request: Request) {
  const parsed = await input(request, signupSchema);
  if (!parsed) return error("이메일, 이름, 12~128자의 비밀번호를 확인해 주세요.", 400);

  const throttled = await limited(request, "signup", parsed.email);
  if (throttled) return throttled;
  if (!authMailConfigured()) return error("지금은 가입 메일을 보낼 수 없습니다.", 503);

  const passwordHash = await hashPassword(parsed.password);
  const token = newToken();
  const claim = newToken();
  const created = await withTransaction(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO users (email, display_name, password_hash)
       VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING
       RETURNING id`,
      [parsed.email, parsed.displayName, passwordHash],
    );
    if (!rows[0]) return false;

    await client.query(
      `INSERT INTO auth_tokens (token_hash, user_id, purpose, claim_hash, expires_at)
       VALUES ($1, $2, 'verify', $3, now() + $4::integer * interval '1 second')`,
      [hashToken(token), rows[0].id, hashToken(claim), verificationDuration],
    );
    return true;
  });

  const response = json({ ok: true }, 202);
  if (created) {
    setVerificationClaim(response, claim);
    sendLinkAfterResponse(parsed.email, "verify", token);
  }
  return response;
}

async function login(request: Request) {
  const parsed = await input(request, loginSchema);
  if (!parsed) return error("이메일과 비밀번호를 확인해 주세요.", 400);

  const throttled = await limited(request, "login", parsed.email);
  if (throttled) return throttled;

  const { rows } = await query<{ id: string; password_hash: string; verified: boolean; suspended: boolean }>(
    `SELECT id, password_hash, email_verified_at IS NOT NULL AS verified,
            suspended_at IS NOT NULL AS suspended
       FROM users WHERE email = $1`,
    [parsed.email],
  );
  const user = rows[0];
  if (!await verifyPassword(parsed.password, user?.password_hash) || !user) {
    return error("이메일 또는 비밀번호가 맞지 않습니다.", 401);
  }
  if (!user.verified) return error("로그인하려면 이메일 주소를 먼저 인증해 주세요.", 403);
  if (user.suspended) return error("이용이 정지된 계정입니다. 운영진에게 문의해 주세요.", 403);

  const token = newToken();
  const previous = await readSessionToken();
  const created = await withTransaction(async (client) => {
    const { rows } = await client.query<{ password_hash: string }>(
      `SELECT password_hash FROM users WHERE id = $1
        AND suspended_at IS NULL AND deleted_at IS NULL FOR UPDATE`,
      [user.id],
    );
    if (rows[0]?.password_hash !== user.password_hash) return false;

    if (previous) {
      await client.query("DELETE FROM auth_sessions WHERE token_hash = $1", [hashToken(previous)]);
    }
    await client.query(
      `INSERT INTO auth_sessions (token_hash, user_id, expires_at)
       VALUES ($1, $2, now() + $3::integer * interval '1 second')`,
      [hashToken(token), user.id, sessionDuration],
    );
    return true;
  });

  if (!created) return error("비밀번호가 변경됐습니다. 다시 로그인해 주세요.", 401);
  const response = json({ ok: true });
  setSessionCookie(response, token);
  return response;
}

async function logout() {
  const token = await readSessionToken();
  if (token) {
    await query("DELETE FROM auth_sessions WHERE token_hash = $1", [hashToken(token)]);
  }
  const response = json({ ok: true });
  setSessionCookie(response, null);
  return response;
}

async function verify(request: Request) {
  const parsed = await input(request, verifySchema);
  if (!parsed) return error("유효하지 않은 인증 링크입니다.", 400);

  const throttled = await limited(request, "verify", parsed.token);
  if (throttled) return throttled;
  const claim = await readVerificationClaim();
  if (!claim) {
    return error("가입한 브라우저에서 인증 링크를 열어 주세요. 다른 브라우저에서는 비밀번호 재설정을 이용할 수 있습니다.", 400);
  }

  const tokenHash = hashToken(parsed.token);
  const claimHash = hashToken(claim);
  const verified = await withTransaction(async (client) => {
    const { rows } = await client.query<{ user_id: string }>(
      `SELECT user_id FROM auth_tokens WHERE token_hash = $1 AND purpose = 'verify'
        AND claim_hash = $2 AND expires_at > now()`,
      [tokenHash, claimHash],
    );
    if (!rows[0]) return false;
    const userId = rows[0].user_id;

    await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [userId]);
    const consumed = await client.query(
      `DELETE FROM auth_tokens WHERE token_hash = $1 AND purpose = 'verify'
        AND claim_hash = $2 AND expires_at > now()`,
      [tokenHash, claimHash],
    );
    if (!consumed.rowCount) return false;

    await client.query(
      "UPDATE users SET email_verified_at = coalesce(email_verified_at, now()) WHERE id = $1",
      [userId],
    );
    return true;
  });

  if (!verified) return error("인증 링크가 만료됐거나 가입한 브라우저와 다릅니다.", 400);
  const response = json({ ok: true });
  setVerificationClaim(response, null);
  return response;
}

async function requestReset(request: Request) {
  const parsed = await input(request, resetRequestSchema);
  if (!parsed) return error("이메일 주소를 확인해 주세요.", 400);

  const throttled = await limited(request, "request-reset", parsed.email);
  if (throttled) return throttled;
  if (!authMailConfigured()) return error("지금은 재설정 메일을 보낼 수 없습니다.", 503);

  const token = newToken();
  const { rowCount } = await query(
    `INSERT INTO auth_tokens (token_hash, user_id, purpose, expires_at)
     SELECT $1, id, 'reset', now() + interval '30 minutes' FROM users WHERE email = $2
       AND suspended_at IS NULL AND deleted_at IS NULL`,
    [hashToken(token), parsed.email],
  );
  if (rowCount) sendLinkAfterResponse(parsed.email, "reset", token);
  return json({ ok: true }, 202);
}

async function reset(request: Request) {
  const parsed = await input(request, resetSchema);
  if (!parsed) return error("재설정 링크와 12~128자의 새 비밀번호를 확인해 주세요.", 400);

  const throttled = await limited(request, "reset", parsed.token);
  if (throttled) return throttled;
  const tokenHash = hashToken(parsed.token);
  const { rows } = await query<{ user_id: string }>(
    `SELECT user_id FROM auth_tokens WHERE token_hash = $1 AND purpose = 'reset' AND expires_at > now()`,
    [tokenHash],
  );
  if (!rows[0]) return error("재설정 링크가 만료됐거나 이미 사용됐습니다.", 400);

  const userId = rows[0].user_id;
  const passwordHash = await hashPassword(parsed.password);
  const updated = await withTransaction(async (client) => {
    const available = await client.query(`
      SELECT id FROM users WHERE id = $1
        AND suspended_at IS NULL AND deleted_at IS NULL FOR UPDATE
    `, [userId]);
    if (!available.rowCount) return false;
    const consumed = await client.query(
      `DELETE FROM auth_tokens WHERE token_hash = $1 AND user_id = $2
        AND purpose = 'reset' AND expires_at > now()`,
      [tokenHash, userId],
    );
    if (!consumed.rowCount) return false;

    await client.query(
      `UPDATE users SET password_hash = $1, email_verified_at = coalesce(email_verified_at, now())
        WHERE id = $2`,
      [passwordHash, userId],
    );
    await client.query("DELETE FROM auth_sessions WHERE user_id = $1", [userId]);
    await client.query("DELETE FROM auth_tokens WHERE user_id = $1", [userId]);
    return true;
  });

  if (!updated) return error("재설정 링크가 만료됐거나 이미 사용됐습니다.", 400);
  const response = json({ ok: true });
  setSessionCookie(response, null);
  setVerificationClaim(response, null);
  return response;
}

export async function GET(_request: Request, { params }: RouteContext) {
  if ((await params).action !== "me") return error("요청한 경로가 없습니다.", 404);
  try {
    return json({ user: await getCurrentUser() });
  } catch {
    console.error("Could not read the auth session.");
    return error("로그인 상태를 확인하지 못했습니다.", 503);
  }
}

export async function POST(request: Request, { params }: RouteContext) {
  try {
    if (!isSameOrigin(request)) return error("이 환경에서 요청을 보낼 수 없습니다.", 403);

    switch ((await params).action) {
      case "signup": return await signup(request);
      case "login": return await login(request);
      case "logout": return await logout();
      case "verify": return await verify(request);
      case "request-reset": return await requestReset(request);
      case "reset": return await reset(request);
      default: return error("요청한 경로가 없습니다.", 404);
    }
  } catch {
    console.error("Could not process the authentication request.");
    return error("요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.", 503);
  }
}
