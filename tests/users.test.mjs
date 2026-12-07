import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import pg from "pg";

const database = process.env.TEST_DATABASE_URL;
const canonicalOrigin = "https://bugbounty.test";

async function localPort() {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()));
  return port;
}

test("admin user management, session revocation and history-preserving deletion", { timeout: 90_000 }, async (t) => {
  assert.ok(database, "Set TEST_DATABASE_URL to a dedicated test database.");
  assert.notEqual(database, process.env.DATABASE_URL, "The test database must differ from DATABASE_URL.");
  execFileSync(process.execPath, ["scripts/migrate.mjs"], {
    env: { ...process.env, DATABASE_URL: database },
    stdio: "inherit",
  });

  const port = await localPort();
  const base = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, [".next/standalone/server.js"], {
    env: { ...process.env, DATABASE_URL: database, APP_URL: canonicalOrigin, PORT: String(port), HOSTNAME: "127.0.0.1", NODE_ENV: "production" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let serverOutput = "";
  for (const stream of [server.stdout, server.stderr]) {
    stream.on("data", (chunk) => { serverOutput = (serverOutput + chunk.toString()).slice(-4_000); });
  }
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) {
      server.kill();
      await once(server, "exit");
    }
  });

  let healthy = false;
  for (let attempt = 0; attempt < 75 && server.exitCode === null; attempt++) {
    healthy = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(1_000) })
      .then((response) => response.ok).catch(() => false);
    if (healthy) break;
    await delay(100);
  }
  assert.ok(healthy, `Built server failed to become ready.\n${serverOutput}`);

  const client = new pg.Client({ connectionString: database });
  await client.connect();
  t.after(() => client.end());
  const run = randomBytes(8).toString("hex");
  const password = `test-password-${run}`;
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
  const passwordHash = `scrypt-v1:${salt.toString("base64url")}:${key.toString("base64url")}`;

  async function session(id) {
    const token = randomBytes(32).toString("base64url");
    await client.query(`
      INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '10 minutes')
    `, [createHash("sha256").update(token).digest("hex"), id]);
    return { id, cookie: `__Host-bb_session=${token}` };
  }

  async function identity(role, name, verified = true) {
    const email = `${run}-${name}@example.test`;
    const { rows: [user] } = await client.query(`
      INSERT INTO users (email, display_name, role, password_hash, email_verified_at)
      VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN now() END) RETURNING id
    `, [email, name, role, passwordHash, verified]);
    return { ...await session(user.id), email };
  }

  async function call(path, { user, method = "GET", data, origin = canonicalOrigin, expected = 200 } = {}) {
    const headers = {};
    if (user) headers.cookie = user.cookie;
    if (method !== "GET") headers.origin = origin;
    if (data !== undefined) headers["content-type"] = "application/json";
    const response = await fetch(base + path, {
      method, headers, body: data === undefined ? undefined : JSON.stringify(data),
      signal: AbortSignal.timeout(5_000),
    });
    const result = await response.json();
    if (expected !== null) assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`);
    return { status: response.status, headers: response.headers, result };
  }

  const admin = await identity("admin", "admin");
  const researcher = await identity("researcher", "researcher");
  const triage = await identity("triage", "triage");
  const finance = await identity("finance", "finance");
  const target = await identity("researcher", "target");
  const unverified = await identity("researcher", "unverified", false);
  const path = `/api/users/${target.id}`;
  const listing = `/api/users?q=${run}`;

  await t.test("admin authorization, same-origin protection and self protection", async () => {
    await call("/api/users", { expected: 401 });
    for (const user of [researcher, triage, finance]) {
      await call("/api/users", { user, expected: 403 });
      await call(path, { user, method: "PATCH", data: { displayName: "차단" }, expected: 403 });
      await call(path, { user, method: "DELETE", expected: 403 });
    }
    await call(path, { user: admin, method: "PATCH", data: { role: "admin" }, origin: "https://unrelated.example.test", expected: 403 });
    await call(path, { user: admin, method: "DELETE", origin: "https://unrelated.example.test", expected: 403 });
    const self = `/api/users/${admin.id}`;
    await call(self, { user: admin, method: "PATCH", data: { role: "researcher" }, expected: 403 });
    await call(self, { user: admin, method: "PATCH", data: { suspended: true }, expected: 403 });
    await call(self, { user: admin, method: "DELETE", expected: 403 });
    const updated = await call(self, { user: admin, method: "PATCH", data: { displayName: "관리자 이름" } });
    assert.equal(updated.result.user.displayName, "관리자 이름");
    assert.equal(updated.result.user.isSelf, true);
    await call("/api/users/not-a-uuid", { user: admin, method: "DELETE", expected: 404 });
    await call(path, { user: admin, method: "PATCH", data: {}, expected: 400 });
    await call(path, { user: admin, method: "PATCH", data: { displayName: " " }, expected: 400 });
    await call(path, { user: admin, method: "PATCH", data: { suspendedReason: "x".repeat(501) }, expected: 400 });
    await call(path, { user: admin, method: "PATCH", data: { verifyEmail: false }, expected: 400 });
  });

  await t.test("listing, literal search, filters, validation and private fields", async () => {
    const listed = await call(listing, { user: admin });
    assert.equal(listed.result.page, 1);
    assert.equal(listed.result.pageCount, 1);
    assert.equal(listed.result.total, 6);
    assert.match(listed.headers.get("cache-control"), /no-store/);
    for (const user of listed.result.users) {
      assert.deepEqual(Object.keys(user).sort(), [
        "id", "email", "displayName", "role", "emailVerified", "suspended", "suspendedReason",
        "suspendedAt", "createdAt", "reportCount", "isSelf",
      ].sort());
      assert.equal(user.reportCount, 0);
    }
    const found = await call(`/api/users?q=${encodeURIComponent(target.email.toUpperCase())}`, { user: admin });
    assert.deepEqual(found.result.users.map((user) => user.id), [target.id]);
    const literal = `%_\\${run}`;
    await call(path, { user: admin, method: "PATCH", data: { displayName: `  ${literal}  ` } });
    const escaped = await call(`/api/users?q=${encodeURIComponent(literal)}`, { user: admin });
    assert.deepEqual(escaped.result.users.map((user) => user.id), [target.id]);
    assert.equal(escaped.result.users[0].displayName, literal);
    assert.equal((await call(`${listing}&status=unverified`, { user: admin })).result.users[0].id, unverified.id);
    assert.equal((await call(`${listing}&role=finance`, { user: admin })).result.users[0].id, finance.id);
    for (const query of ["page=0", "page=1.5", "status=unknown", "role=unknown", `q=${"x".repeat(101)}`]) {
      await call(`/api/users?${query}`, { user: admin, expected: 400 });
    }
    const verified = await call(`/api/users/${unverified.id}`, { user: admin, method: "PATCH", data: { verifyEmail: true } });
    assert.equal(verified.result.user.emailVerified, true);
  });

  await t.test("suspension revokes sessions and tokens immediately; unsuspension allows fresh login", async () => {
    const resetToken = randomBytes(32).toString("base64url");
    await client.query(`
      INSERT INTO auth_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1, $2, 'reset', now() + interval '10 minutes')
    `, [createHash("sha256").update(resetToken).digest("hex"), target.id]);
    const suspended = await call(path, { user: admin, method: "PATCH", data: { suspended: true, suspendedReason: "  테스트 정지  " } });
    assert.equal(suspended.result.user.suspended, true);
    assert.equal(suspended.result.user.suspendedReason, "테스트 정지");
    assert.ok(suspended.result.user.suspendedAt);
    assert.deepEqual((await call("/api/auth/me", { user: target })).result, { user: null });
    await call("/api/reports", { user: target, expected: 401 });
    for (const table of ["auth_sessions", "auth_tokens"]) {
      assert.equal((await client.query(`SELECT count(*)::integer AS count FROM ${table} WHERE user_id = $1`, [target.id])).rows[0].count, 0);
    }
    // Even a session or reset token inserted after suspension must not bypass account state checks.
    const stale = await session(target.id);
    assert.deepEqual((await call("/api/auth/me", { user: stale })).result, { user: null });
    await client.query(`
      INSERT INTO auth_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1, $2, 'reset', now() + interval '10 minutes')
    `, [createHash("sha256").update(resetToken).digest("hex"), target.id]);
    const deniedReset = await call("/api/auth/reset", { method: "POST", data: { token: resetToken, password }, expected: 400 });
    assert.equal(deniedReset.result.error, "재설정 링크가 만료됐거나 이미 사용됐습니다.");
    const wrongPassword = await call("/api/auth/login", {
      method: "POST", data: { email: target.email, password: "incorrect-password" }, expected: 401,
    });
    assert.equal(wrongPassword.result.error, "이메일 또는 비밀번호가 맞지 않습니다.");
    const deniedLogin = await call("/api/auth/login", { method: "POST", data: { email: target.email, password }, expected: 403 });
    assert.equal(deniedLogin.result.error, "이용이 정지된 계정입니다. 운영진에게 문의해 주세요.");
    const filtered = await call(`${listing}&status=suspended`, { user: admin });
    assert.deepEqual(filtered.result.users.map((user) => user.id), [target.id]);
    assert.ok(!(await call(`${listing}&status=active`, { user: admin })).result.users.some((user) => user.id === target.id));
    const restored = await call(path, { user: admin, method: "PATCH", data: { suspended: false, suspendedReason: "이 값도 지워져야 합니다." } });
    assert.equal(restored.result.user.suspended, false);
    assert.equal(restored.result.user.suspendedAt, null);
    assert.equal(restored.result.user.suspendedReason, null);
    // Deleted sessions stay invalid after unsuspending.
    assert.deepEqual((await call("/api/auth/me", { user: target })).result, { user: null });
    const loggedIn = await call("/api/auth/login", { method: "POST", data: { email: target.email, password } });
    const cookie = loggedIn.headers.get("set-cookie").split(";")[0];
    assert.equal((await call("/api/auth/me", { user: { cookie } })).result.user.id, target.id);
  });

  await t.test("role change revokes sessions and audit details contain no personal data", async () => {
    const fresh = await session(target.id);
    const changed = await call(path, { user: admin, method: "PATCH", data: { role: "triage" } });
    assert.equal(changed.result.user.role, "triage");
    assert.deepEqual((await call("/api/auth/me", { user: fresh })).result, { user: null });
    const listed = await call(`${listing}&role=triage`, { user: admin });
    assert.equal(listed.result.users.find((user) => user.id === target.id).role, "triage");
    const events = await client.query("SELECT details FROM audit_events WHERE action = 'user.updated' AND subject_id = $1 ORDER BY id", [target.id]);
    assert.ok(events.rows.length > 0);
    for (const { details } of events.rows) {
      assert.ok(Array.isArray(details.fields));
      assert.ok(Object.keys(details).every((key) => ["fields", "role", "suspended"].includes(key)));
      assert.ok(!JSON.stringify(details).includes(target.email));
      assert.ok(!JSON.stringify(details).includes("테스트 정지"));
    }
  });

  await t.test("deletion removes inactive accounts and anonymizes reporters without losing history", async () => {
    const inactive = await identity("researcher", "inactive");
    const removed = await call(`/api/users/${inactive.id}`, { user: admin, method: "DELETE" });
    assert.deepEqual(removed.result, { ok: true, mode: "removed" });
    assert.equal((await client.query("SELECT id FROM users WHERE id = $1", [inactive.id])).rowCount, 0);
    assert.equal((await client.query("SELECT user_id FROM auth_sessions WHERE user_id = $1", [inactive.id])).rowCount, 0);
    const slug = `users-${run}`;
    await call("/api/programs", { user: admin, method: "POST", expected: 201, data: {
      slug, name: "사용자 관리 테스트", summary: "계정 삭제 후 기록 보존 확인", policy: "허가된 자산에서만 테스트하세요.",
      scope: ["users.example.test"], status: "open",
    } });
    const report = await call("/api/reports", { user: researcher, method: "POST", expected: 201, data: {
      programSlug: slug, title: "삭제 후에도 남아야 할 제보", body: "기록 보존을 확인하는 통합 테스트 제보입니다.",
      asset: "users.example.test", selfVector: "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H",
    } });
    const reportId = report.result.report.id;
    const reported = await call(`${listing}&role=researcher`, { user: admin });
    assert.equal(reported.result.users.find((user) => user.id === researcher.id).reportCount, 1);
    await client.query("UPDATE reports SET assignee_id = $1 WHERE id = $2", [researcher.id, reportId]);
    const anonymized = await call(`/api/users/${researcher.id}`, { user: admin, method: "DELETE" });
    assert.deepEqual(anonymized.result, { ok: true, mode: "anonymized" });
    const { rows: [stored] } = await client.query("SELECT * FROM users WHERE id = $1", [researcher.id]);
    assert.equal(stored.email, `deleted-${researcher.id}@deleted.invalid`);
    assert.equal(stored.display_name, "삭제된 사용자");
    assert.equal(stored.password_hash, "deleted");
    assert.equal(stored.email_verified_at, null);
    assert.equal(stored.role, "researcher");
    assert.equal(stored.suspended_at, null);
    assert.equal(stored.suspended_reason, null);
    assert.ok(stored.deleted_at);
    const detail = await call(`/api/reports/${reportId}`, { user: admin });
    assert.equal(detail.result.report.reporterName, "삭제된 사용자");
    assert.equal(detail.result.report.assigneeId, null);
    const listed = await call("/api/users?q=deleted-", { user: admin });
    assert.ok(!listed.result.users.some((user) => user.id === researcher.id));
    await call(`/api/users/${researcher.id}`, { user: admin, method: "PATCH", data: { displayName: "복원" }, expected: 404 });
    await call(`/api/users/${researcher.id}`, { user: admin, method: "DELETE", expected: 404 });
    const stale = await session(researcher.id);
    assert.deepEqual((await call("/api/auth/me", { user: stale })).result, { user: null });
    await call("/api/auth/login", { method: "POST", data: { email: researcher.email, password }, expected: 401 });
    const events = await client.query("SELECT subject_id, details FROM audit_events WHERE action = 'user.deleted' AND subject_id = ANY($1::uuid[])", [[inactive.id, researcher.id]]);
    assert.deepEqual(events.rows.find((event) => event.subject_id === inactive.id).details, { mode: "removed" });
    assert.deepEqual(events.rows.find((event) => event.subject_id === researcher.id).details, { mode: "anonymized" });
  });

  await t.test("two admins cannot concurrently demote each other", async () => {
    const left = await identity("admin", "left-admin");
    const right = await identity("admin", "right-admin");
    const results = await Promise.all([
      call(`/api/users/${right.id}`, { user: left, method: "PATCH", data: { role: "researcher" }, expected: null }),
      call(`/api/users/${left.id}`, { user: right, method: "PATCH", data: { role: "researcher" }, expected: null }),
    ]);
    assert.equal(results.filter((response) => response.status === 200).length, 1);
    assert.ok(results.some((response) => response.status === 401 || response.status === 403));
    const survivors = await client.query("SELECT id FROM users WHERE id = ANY($1::uuid[]) AND role = 'admin'", [[left.id, right.id]]);
    assert.equal(survivors.rowCount, 1);
  });

  await t.test("pagination limits each page to 30 users", async () => {
    await client.query(`
      INSERT INTO users (email, display_name, password_hash)
      SELECT $1 || '-page-' || n || '@example.test', $1 || '-page-' || n, 'test-no-password-login'
      FROM generate_series(1, 31) n
    `, [run]);
    const first = (await call(`/api/users?q=${run}-page-`, { user: admin })).result;
    const second = (await call(`/api/users?q=${run}-page-&page=2`, { user: admin })).result;
    assert.equal(first.total, 31);
    assert.equal(first.pageCount, 2);
    assert.equal(first.users.length, 30);
    assert.equal(second.page, 2);
    assert.equal(second.users.length, 1);
    assert.equal(new Set([...first.users, ...second.users].map((user) => user.id)).size, 31);
  });
});
