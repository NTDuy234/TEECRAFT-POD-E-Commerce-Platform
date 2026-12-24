import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "../config/env.js";
import { hashPassword } from "./crypto.js";
import { pool } from "./db.js";
import { objectExistsInPrivateBucket, uploadPrivateObject } from "./minio.js";

function buildSeedPreviewSvg(title: string, subtitle: string, badge: string): Buffer {
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f0fdfa"/>
      <stop offset="100%" stop-color="#ccfbf1"/>
    </linearGradient>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <rect x="64" y="64" width="672" height="672" rx="28" fill="#ffffff" stroke="#00b9bd" stroke-width="4" stroke-dasharray="12 10"/>
  <rect x="260" y="180" width="280" height="44" rx="22" fill="#00b9bd"/>
  <text x="400" y="209" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(badge)}</text>
  <text x="400" y="385" font-family="Arial, sans-serif" font-size="38" font-weight="700" fill="#0f172a" text-anchor="middle">${esc(title)}</text>
  <text x="400" y="440" font-family="Arial, sans-serif" font-size="22" fill="#475569" text-anchor="middle">${esc(subtitle)}</text>
  <text x="400" y="620" font-family="Arial, sans-serif" font-size="16" fill="#64748b" text-anchor="middle">TeeCraft Seed Asset (Fallback Preview)</text>
</svg>`;
  return Buffer.from(svg, "utf8");
}

const SEEDED_PRIVATE_ASSETS: Array<{ key: string; title: string; subtitle: string; badge: string }> = [
  {
    key: "designs/saigon-after-dark-v1.png",
    title: "Alchemist Brothers",
    subtitle: "Tệp thiết kế mẫu (Seed Design)",
    badge: "TEECRAFT DESIGN",
  },
  {
    key: "designs/rong-neon-v1.png",
    title: "Samurai Neon Sketch",
    subtitle: "Tệp thiết kế chờ duyệt (Seed Design)",
    badge: "TEECRAFT DESIGN",
  },
  {
    key: "designs/nhip-dieu-v1.png",
    title: "Mecha Pilot Draft",
    subtitle: "Bản phác thảo mẫu (Seed Design)",
    badge: "TEECRAFT DESIGN",
  },
  {
    key: "returns/tc-2026-1839-evidence.jpg",
    title: "TC-2026-1839",
    subtitle: "Ảnh bằng chứng mẫu (Hình in lệch góc dưới)",
    badge: "RETURN EVIDENCE",
  },
];

async function ensureSeededPrivateAssets(): Promise<void> {
  for (const item of SEEDED_PRIVATE_ASSETS) {
    try {
      const exists = await objectExistsInPrivateBucket(item.key);
      if (!exists) {
        await uploadPrivateObject(
          item.key,
          buildSeedPreviewSvg(item.title, item.subtitle, item.badge),
          "image/svg+xml",
        );
      }
    } catch (err) {
      console.warn(`[DB Bootstrap] Could not seed private asset ${item.key}:`, err);
    }
  }
}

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
  importedTeeFuryCatalog: boolean;
  upgradedDemoAccounts: number;
}> {
  const client = await pool.connect();
  let seededFreshSchema = false;
  const appliedMigrations: string[] = [];
  let importedTeeFuryCatalog = false;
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

    // Auto-import 500 real TeeFury products when the database only contains blank placeholder seed rows
    const teefuryFlag = await client.query<{ filename: string }>(
      `SELECT filename FROM schema_migrations WHERE filename = 'auto_import_500_teefury_v1'`,
    );
    if (teefuryFlag.rows.length === 0) {
      const realImgRes = await client.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM mockups WHERE image_key LIKE 'https://%'`,
      );
      if ((realImgRes.rows[0]?.cnt ?? 0) === 0) {
        const teefuryPath = resolveRepoPath("crawler/output/import_500_teefury.sql");
        console.log("[DB Bootstrap] Importing 500 real TeeFury products in batches...");
        const rawSql = fs.readFileSync(teefuryPath, "utf8");
        const statements = rawSql
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(
            (line) =>
              line.length > 0 &&
              !line.startsWith("--") &&
              !/^(BEGIN|COMMIT);$/i.test(line),
          );

        await client.query("BEGIN");
        try {
          const BATCH_SIZE = 300;
          for (let i = 0; i < statements.length; i += BATCH_SIZE) {
            await client.query(statements.slice(i, i + BATCH_SIZE).join("\n"));
          }
          await client.query(
            `INSERT INTO schema_migrations (filename) VALUES ('auto_import_500_teefury_v1') ON CONFLICT (filename) DO NOTHING`,
          );
          await client.query("COMMIT");
          importedTeeFuryCatalog = true;
          console.log(`[DB Bootstrap] Imported 500 TeeFury products (${statements.length} SQL statements).`);
        } catch (err) {
          await client.query("ROLLBACK").catch(() => {});
          throw err;
        }
      } else {
        await client.query(
          `INSERT INTO schema_migrations (filename) VALUES ('auto_import_500_teefury_v1') ON CONFLICT (filename) DO NOTHING`,
        );
      }
    }

    if (env.allowDemoAccounts) {
      const placeholderUsers = await client.query<{ user_id: string }>(
        `SELECT user_id FROM users
         WHERE password_hash LIKE '$2b$10$teecraftdemoplaceholderhash%'
           AND email IN (
             'minhanh@example.com',
             'hamy@example.com',
             'linh.nguyen@studio.vn',
             'reviewer@teecraft.vn',
             'ops@teecraft.vn',
             'admin@teecraft.vn'
           )`,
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

    await ensureSeededPrivateAssets();

    return { seededFreshSchema, appliedMigrations, importedTeeFuryCatalog, upgradedDemoAccounts };
  } finally {
    await client.query(`SELECT pg_advisory_unlock(31204000)`).catch(() => {});
    client.release();
  }
}
