import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "../config/env.js";
import { hashPassword } from "./crypto.js";
import { pool } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveRepoPath(relPath: string): string {
  const candidates = [
    path.resolve(process.cwd(), relPath),
    path.resolve(process.cwd(), "..", relPath),
    path.resolve(__dirname, "../../..", relPath),
    path.resolve(__dirname, "../../../..", relPath),
  ];
  for (const cand of candidates) {
    if (fs.existsSync(cand)) return cand;
  }
  throw new Error(`[DB Bootstrap] Cannot locate SQL path: ${relPath}`);
}

/**
 * Idempotently initialize fresh PostgreSQL databases (e.g. Neon Free tier) with:
 * 1) 35 master tables (04_teecraft_master_35_tables.sql) + demo/500 catalog seed (02_seed.sql)
 * 2) Pending incremental SQL migrations (infra/postgres/migrations/*.sql)
 * 3) Scrypt password upgrade for seeded demo accounts when ALLOW_DEMO_ACCOUNTS=true
 */
export async function ensureDatabaseInitialized(): Promise<{
  seededFreshSchema: boolean;
  appliedMigrations: string[];
  upgradedDemoAccounts: number;
}> {
  const client = await pool.connect();
  let seededFreshSchema = false;
  const appliedMigrations: string[] = [];
  let upgradedDemoAccounts = 0;

  try {
    await client.query(`SELECT pg_advisory_lock(31204000)`);

    const rolesTable = await client.query<{ reg: string | null }>(
      `SELECT to_regclass('public.roles')::text AS reg`,
    );

    if (!rolesTable.rows[0]?.reg) {
      console.log("[DB Bootstrap] Fresh database detected — applying 35-table master schema & seed...");
      const schemaSql = fs.readFileSync(
        resolveRepoPath("TEECRAFT_FINAL_PACKAGE/02_SYSTEM_WIDE/04_teecraft_master_35_tables.sql"),
        "utf8",
      );
      const seedSql = fs.readFileSync(
        resolveRepoPath("infra/postgres/init/02_seed.sql"),
        "utf8",
      );
      await client.query(schemaSql);
      await client.query(seedSql);
      seededFreshSchema = true;
    }

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const migrationsDir = resolveRepoPath("infra/postgres/migrations");
    const migrationFiles = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of migrationFiles) {
      const check = await client.query<{ filename: string }>(
        `SELECT filename FROM schema_migrations WHERE filename = $1`,
        [file],
      );
      if (check.rows.length > 0) continue;

      console.log(`[DB Bootstrap] Applying migration ${file}...`);
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      await client.query(sql);
      await client.query(
        `INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING`,
        [file],
      );
      appliedMigrations.push(file);
    }

    if (env.allowDemoAccounts) {
      const placeholderUsers = await client.query<{ user_id: string }>(
        `SELECT user_id FROM users WHERE password_hash LIKE '$2b$10$teecraftdemoplaceholderhash%'`,
      );
      if (placeholderUsers.rows.length > 0) {
        const demoPassword = process.env.DEMO_DEFAULT_PASSWORD || "teecraft123";
        for (const u of placeholderUsers.rows) {
          await client.query(`UPDATE users SET password_hash = $2, updated_at = NOW() WHERE user_id = $1`, [
            u.user_id,
            hashPassword(demoPassword),
          ]);
          upgradedDemoAccounts++;
        }
      }
    }

    return { seededFreshSchema, appliedMigrations, upgradedDemoAccounts };
  } finally {
    await client.query(`SELECT pg_advisory_unlock(31204000)`).catch(() => {});
    client.release();
  }
}
