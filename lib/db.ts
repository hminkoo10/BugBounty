import { Pool, type PoolClient, type QueryResultRow } from "pg";

const databaseState = globalThis as typeof globalThis & { bugBountyPool?: Pool };

function getPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");
  databaseState.bugBountyPool ??= new Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 3_000,
    statement_timeout: 8_000,
  });
  return databaseState.bugBountyPool;
}

export const pool = {
  query<T extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]) {
    return getPool().query<T>(sql, params);
  },
  connect() {
    return getPool().connect();
  },
};

export const query = pool.query;

export async function withTransaction<T>(task: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await task(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
