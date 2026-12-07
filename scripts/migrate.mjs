import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
await client.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(219493284)");
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  const migrations = new URL("../db/", import.meta.url);
  const files = (await readdir(migrations)).filter((name) => /^\d{3}-[a-z-]+\.sql$/.test(name)).sort();
  if (!files.length) throw new Error("No migrations found");

  for (const filename of files) {
    const sql = await readFile(new URL(filename, migrations), "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");
    const result = await client.query("SELECT checksum FROM schema_migrations WHERE filename = $1", [filename]);
    if (result.rows.length) {
      if (result.rows[0].checksum !== checksum) throw new Error(`Applied migration changed: ${filename}`);
      continue;
    }
    await client.query(sql);
    await client.query("INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)", [filename, checksum]);
    console.log(`Applied ${filename}`);
  }
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  await client.end();
}
