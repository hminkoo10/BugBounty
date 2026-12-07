import pg from "pg";

const [rawEmail, role] = process.argv.slice(2);
const roles = ["researcher", "triage", "finance", "admin"];
if (!rawEmail || !roles.includes(role)) {
  console.error("Usage: node --env-file=.env.local scripts/grant-role.mjs EMAIL ROLE");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL before running the role command.");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
let client;
try {
  client = await pool.connect();
  await client.query("BEGIN");
  const { rows } = await client.query(
    `UPDATE users SET role = $1
     WHERE email = $2 AND email_verified_at IS NOT NULL
     RETURNING id`,
    [role, rawEmail.trim().toLowerCase()],
  );
  if (!rows[0]) throw new Error("Account is missing or unverified.");

  await client.query("DELETE FROM auth_sessions WHERE user_id = $1", [rows[0].id]);
  await client.query("COMMIT");
  console.log(`Granted the ${role} role. The user must sign in again.`);
} catch {
  await client?.query("ROLLBACK").catch(() => {});
  console.error("Could not grant the role. Check the database and confirm the account is verified.");
  process.exitCode = 1;
} finally {
  client?.release();
  await pool.end();
}
