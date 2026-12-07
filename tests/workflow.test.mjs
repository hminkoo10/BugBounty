import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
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

test("public program, private self-assessed report, triage and manual KRW payout", { timeout: 60_000 }, async (t) => {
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

  async function identity(role, displayName) {
    const { rows: [user] } = await client.query(`
      INSERT INTO users (email, display_name, role, password_hash, email_verified_at)
      VALUES ($1, $2, $3, 'test-user-no-password-login', now()) RETURNING id
    `, [`${run}-${displayName}@example.test`, displayName, role]);
    const token = randomBytes(32).toString("base64url");
    await client.query(`
      INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '10 minutes')
    `, [createHash("sha256").update(token).digest("hex"), user.id]);
    return { id: user.id, cookie: `__Host-bb_session=${token}` };
  }

  const admin = await identity("admin", "admin");
  const researcher = await identity("researcher", "reporter");
  const other = await identity("researcher", "another");
  const triage = await identity("triage", "triager");
  const finance = await identity("finance", "finance");

  async function call(path, { user, method = "GET", data, form, origin = canonicalOrigin, expected = 200 } = {}) {
    const headers = {};
    if (user) headers.cookie = user.cookie;
    if (method !== "GET") headers.origin = origin;
    if (data !== undefined) headers["content-type"] = "application/json";
    const response = await fetch(base + path, {
      method,
      headers,
      body: form ?? (data === undefined ? undefined : JSON.stringify(data)),
      signal: AbortSignal.timeout(5_000),
    });
    const result = response.headers.get("content-type")?.includes("application/json")
      ? await response.json() : Buffer.from(await response.arrayBuffer());
    if (expected !== null) assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(result)}`);
    return { status: response.status, headers: response.headers, result };
  }

  const slug = `example-${run}`;
  const program = {
    slug, name: "샘플 연구 프로그램", summary: "통합 테스트에 사용하는 공개 안내",
    policy: "허가된 샘플 자산에서 관찰한 영향만 제보해 주세요.",
    scope: ["product.example.test"], status: "draft",
    rewardSchedule: {
      info: { min: 0, max: 0 }, low: null, medium: null,
      high: { min: 1_700_000, max: 3_000_000 }, critical: null,
    },
  };

  await call("/api/programs", { user: researcher, method: "POST", data: program, expected: 403 });
  await call("/api/programs", { user: admin, method: "POST", data: program, origin: "https://unrelated.example.test", expected: 403 });
  await call("/api/programs", { user: admin, method: "POST", data: program, expected: 201 });
  await call(`/api/programs/${slug}`, { expected: 404 });
  await call(`/api/programs/${slug}`, { user: admin, method: "PATCH", data: { ...program, status: "open" } });
  const published = (await call(`/api/programs/${slug}`)).result.program;
  assert.deepEqual(published.rewardSchedule.high, { min: 1_700_000, max: 3_000_000 });
  assert.equal(published.policyVersion, 2);

  const input = {
    programSlug: slug, title: "테스트 제보의 접근 제한",
    body: "샘플 기능에서 확인한 동작을 담은 테스트 제보입니다.",
    asset: program.scope[0], selfVector: "CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H",
    selfRationale: "중요한 데이터에 영향을 줄 수 있습니다.",
  };
  await call("/api/reports", { user: researcher, method: "POST", data: { ...input, selfVector: "CVSS:3.1/AV:N" }, expected: 400 });
  await call("/api/reports", { user: researcher, method: "POST", data: { ...input, selfRationale: "" }, expected: 400 });
  await call("/api/reports", { user: researcher, method: "POST", data: { ...input, asset: "outside.example.test" }, expected: 400 });
  const submission = await call("/api/reports", { user: researcher, method: "POST", data: input, expected: 201 });
  const reportId = submission.result.report.id;
  const reportPath = `/api/reports/${reportId}`;
  await call(reportPath, { expected: 401 });
  await call(reportPath, { user: other, expected: 404 });
  await call(reportPath, { user: finance, expected: 404 });
  await call(reportPath, { user: researcher, method: "PATCH", data: { status: "accepted" }, expected: 403 });

  await call(`/api/programs/${slug}`, { user: admin, method: "PATCH", data: { ...program, status: "closed" } });
  const detail = await call(reportPath, { user: researcher });
  assert.equal(detail.result.report.policyVersion, 2);
  assert.equal(detail.result.report.selfScore, 88);
  assert.equal(detail.result.report.selfCvss, 8.8);
  assert.equal(detail.result.report.selfVector, input.selfVector);
  assert.equal(detail.result.report.selfSeverity, "high");
  assert.equal(detail.result.report.severity, null);
  assert.match(detail.headers.get("cache-control"), /no-store/);

  await call(reportPath, { user: triage, method: "PATCH", data: { status: "in_review", assignToSelf: true } });
  await call(`${reportPath}/comments`, { user: triage, method: "POST", data: { body: "운영진 내부 메모", internal: true }, expected: 201 });
  await call(`${reportPath}/comments`, { user: researcher, method: "POST", data: { body: "연구자 추가 답변", internal: false }, expected: 201 });
  const researcherComments = (await call(reportPath, { user: researcher })).result.comments;
  assert.equal(researcherComments.length, 1);
  assert.equal(researcherComments[0].fromStaff, false);
  const staffComments = (await call(reportPath, { user: triage })).result.comments;
  assert.equal(staffComments.length, 2);
  assert.deepEqual(staffComments.map((comment) => comment.fromStaff), [true, false]);

  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR5sAAAAASUVORK5CYII=", "base64");
  const form = new FormData();
  form.append("file", new Blob([png], { type: "image/png" }), "sample.png");
  const upload = await call(`${reportPath}/attachments`, { user: researcher, method: "POST", form, expected: 201 });
  const download = `${reportPath}/attachments/${upload.result.attachment.id}`;
  await call(download, { user: other, expected: 404 });
  const authorized = await call(download, { user: researcher });
  assert.deepEqual(authorized.result, png);
  assert.match(authorized.headers.get("content-disposition"), /^attachment;/);

  await call(reportPath, { user: triage, method: "PATCH", data: { status: "accepted" }, expected: 400 });
  await call(reportPath, { user: triage, method: "PATCH", data: { status: "accepted", severity: "medium" } });
  const evaluated = (await call(reportPath, { user: researcher })).result.report;
  assert.equal(evaluated.severity, "medium");
  assert.equal(evaluated.selfSeverity, "high");
  assert.equal((await call(reportPath, { user: triage })).result.report.rewardSchedule.high.min, 1_700_000);
  // A valid report keeps its severity, also once it is marked resolved.
  await call(reportPath, { user: triage, method: "PATCH", data: { severity: null }, expected: 400 });
  await call(reportPath, { user: triage, method: "PATCH", data: { status: "resolved", severity: null }, expected: 400 });
  // Saving the same values again succeeds without a new audit entry.
  const audits = async () => Number((await client.query(
    "SELECT count(*) FROM audit_events WHERE subject_id = $1 AND action = 'report.updated'", [reportId],
  )).rows[0].count);
  const auditsBefore = await audits();
  await call(reportPath, { user: triage, method: "PATCH", data: { status: "accepted", severity: "medium" } });
  assert.equal(await audits(), auditsBefore);
  const reward = await call(`${reportPath}/payout`, {
    user: triage, method: "POST", data: { amount: 750_000, reason: "확인한 영향과 프로그램 기준을 반영함" }, expected: 201,
  });
  const payoutPath = `/api/payouts/${reward.result.payout.id}`;
  await call("/api/payouts", { user: researcher, expected: 403 });
  await call(payoutPath, { user: finance, method: "PATCH", data: { action: "record_paid" }, expected: 409 });
  const approvers = [finance, admin];
  const approvals = await Promise.all(approvers.map((user) => call(payoutPath, {
    user, method: "PATCH", data: { action: "approve" }, expected: null,
  })));
  assert.deepEqual(approvals.map((response) => response.status).sort(), [200, 409]);
  const winner = approvals.findIndex((response) => response.status === 200);
  await call(payoutPath, { user: approvers[1 - winner], method: "PATCH", data: { action: "record_paid" }, expected: 403 });
  const recorded = await call(payoutPath, {
    user: approvers[winner], method: "PATCH", data: { action: "record_paid", reference: "local-test-transfer" },
  });
  assert.equal(recorded.result.payout.status, "paid");
  assert.ok(recorded.result.payout.approvedAt);
  assert.ok(recorded.result.payout.paidAt);
  const researcherReward = (await call(reportPath, { user: researcher })).result.payout;
  assert.equal(researcherReward.status, "paid");
  assert.equal(researcherReward.amount, 750_000);
  assert.equal(researcherReward.reference, undefined);
});
