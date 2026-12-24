import pg, { type PoolClient, type QueryResultRow } from "pg";
import { AsyncLocalStorage } from "node:async_hooks";
import { env } from "../config/env.js";

const { Pool } = pg;
const transaction = new AsyncLocalStorage<PoolClient>();

// Opt in only for workflows that call several ports in one database transaction.
export function withUnitOfWork<T>(fn: () => Promise<T>): Promise<T> {
  return withTransaction((client) => transaction.run(client, fn));
}

const disableSsl = /[?&]sslmode=disable/i.test(env.databaseUrl);
const requiresSsl =
  !disableSsl &&
  (/[?&]sslmode=(require|verify-ca|verify-full|prefer)/i.test(env.databaseUrl) ||
    /^(require|verify-ca|verify-full)$/i.test(process.env.PGSSLMODE || ""));

export const pool = new Pool({
  connectionString: env.databaseUrl,
  max: 20,
  idleTimeoutMillis: 30000,
  ...(requiresSsl ? { ssl: { rejectUnauthorized: false } } : {}),
});

pool.on("error", (err) => {
  console.error("[TeeCraft API] Unexpected idle PostgreSQL client error:", err.message);
});

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<pg.QueryResult<T>> {
  return (transaction.getStore() ?? pool).query<T>(text, params);
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const current = transaction.getStore();
  if (current) return fn(current);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
