import { ensureDatabaseInitialized } from "../infra/db-bootstrap.js";
import { pool } from "../infra/db.js";

async function main() {
  try {
    const res = await ensureDatabaseInitialized();
    console.log("[DB Init] Complete:", JSON.stringify(res));
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[DB Init] Failed:", err);
  process.exit(1);
});
