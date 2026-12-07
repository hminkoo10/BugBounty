import { createHash, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { query } from "./db";

export type Role = "researcher" | "triage" | "finance" | "admin";

export type AuthUser = {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  emailVerified: boolean;
};

const sessionDuration = 60 * 60 * 24 * 7;
export const verificationDuration = 60 * 60 * 24;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

function secureCookies() {
  return process.env.NODE_ENV === "production";
}

function sessionCookie() {
  return secureCookies() ? "__Host-bb_session" : "bb_session";
}

function claimCookie() {
  return secureCookies() ? "__Host-bb_verify" : "bb_verify";
}

export function appUrl(): URL {
  const configuredUrl = process.env.APP_URL;
  if (!configuredUrl && secureCookies()) {
    throw new Error("Set APP_URL to the public HTTPS URL.");
  }

  const url = new URL(configuredUrl ?? "http://localhost:3000");
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
    (url.protocol !== "https:" && (secureCookies() || !local || url.protocol !== "http:"))
  ) {
    throw new Error("APP_URL must be an origin with no path or credentials.");
  }
  return url;
}

export function isSameOrigin(request: Request): boolean {
  return request.headers.get("origin") === appUrl().origin;
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isToken(value: string | undefined): value is string {
  return !!value && tokenPattern.test(value);
}

export async function readSessionToken() {
  const token = (await cookies()).get(sessionCookie())?.value;
  return isToken(token) ? token : null;
}

export async function readVerificationClaim() {
  const token = (await cookies()).get(claimCookie())?.value;
  return isToken(token) ? token : null;
}

function cookieOptions(path: string, maxAge: number) {
  return {
    path,
    maxAge,
    httpOnly: true,
    secure: secureCookies(),
    sameSite: "lax" as const,
  };
}

export function setSessionCookie(response: NextResponse, token: string | null) {
  response.cookies.set(sessionCookie(), token ?? "", cookieOptions("/", token ? sessionDuration : 0));
}

export function setVerificationClaim(response: NextResponse, token: string | null) {
  response.cookies.set(
    claimCookie(),
    token ?? "",
    cookieOptions("/", token ? verificationDuration : 0),
  );
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const token = await readSessionToken();
  if (!token) return null;

  const { rows } = await query<AuthUser>(
    `SELECT u.id, u.email, u.display_name AS "displayName", u.role,
            u.email_verified_at IS NOT NULL AS "emailVerified"
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()
        AND u.suspended_at IS NULL AND u.deleted_at IS NULL`,
    [hashToken(token)],
  );
  return rows[0] ?? null;
}

function clientBucket(request: Request): string {
  const ip = request.headers.get("x-real-ip")?.trim();
  return process.env.AUTH_TRUST_PROXY === "1" && ip && isIP(ip) ? ip : "unattributed";
}

type RateAction = "signup" | "login" | "request-reset" | "reset" | "verify";

const limits = {
  signup: { identity: 4, client: 12, unknownClient: 100, seconds: 3600 },
  login: { identity: 8, client: 40, unknownClient: 240, seconds: 900 },
  "request-reset": { identity: 3, client: 10, unknownClient: 100, seconds: 3600 },
  reset: { identity: 8, client: 24, unknownClient: 150, seconds: 900 },
  verify: { identity: 10, client: 30, unknownClient: 180, seconds: 900 },
} satisfies Record<RateAction, { identity: number; client: number; unknownClient: number; seconds: number }>;

export async function takeAuthRateLimit(
  request: Request,
  action: RateAction,
  identity: string,
): Promise<number | null> {
  const config = limits[action];
  const client = clientBucket(request);
  const clientLimit = client === "unattributed" ? config.unknownClient : config.client;
  const bumpBucket = `ON CONFLICT (bucket) DO UPDATE SET
    hits = CASE WHEN r.started_at <= now() - $3::integer * interval '1 second'
                THEN 1 ELSE least(r.hits + 1, 1000000) END,
    started_at = CASE WHEN r.started_at <= now() - $3::integer * interval '1 second'
                      THEN now() ELSE r.started_at END
    RETURNING hits, started_at`;

  // A capped source must not create fresh buckets by changing the identity on every request.
  const { rows } = await query<{ retrySeconds: number }>(
    `WITH client_rate AS (
       INSERT INTO auth_rate_limits AS r (bucket, hits)
       VALUES ($1, 1)
       ${bumpBucket}
     ), identity_rate AS (
       INSERT INTO auth_rate_limits AS r (bucket, hits)
       SELECT $2, 1 FROM client_rate WHERE hits <= $4
       ${bumpBucket}
     )
     SELECT greatest(1, ceil(extract(epoch FROM started_at + $3::integer * interval '1 second' - now())))::integer
       AS "retrySeconds"
     FROM (
       SELECT started_at FROM client_rate WHERE hits > $4
       UNION ALL
       SELECT started_at FROM identity_rate WHERE hits > $5
     ) rejected`,
    [hashToken(`${action}:client:${client}`), hashToken(`${action}:identity:${identity}`),
      config.seconds, clientLimit, config.identity],
  );

  return rows[0]?.retrySeconds ?? null;
}

export { sessionDuration };
