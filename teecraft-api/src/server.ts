import { env } from "./config/env.js";
import { ensureDatabaseInitialized } from "./infra/db-bootstrap.js";
import { createApp } from "./app.js";

async function startServer() {
  if (env.autoInitDb) {
    const initSummary = await ensureDatabaseInitialized();
    console.log("[TeeCraft API] DB bootstrap:", JSON.stringify(initSummary));
  }

  const { app, p2Service, p3Service } = createApp();

  p3Service.startWorker();

  const expireTimer = setInterval(() => {
    void p2Service.expireUnpaidPendingOrders().catch((err) => {
      console.error("[TeeCraft API] PendingOrder expiration error:", err);
    });
  }, 5 * 60 * 1000);
  expireTimer.unref();

  const server = app.listen(env.apiPort, "0.0.0.0", () => {
    console.log(
      `[TeeCraft API] Listening on http://0.0.0.0:${env.apiPort} (storage=${env.storageDriver}, env=${env.nodeEnv})`,
    );
  });

  async function shutdown() {
    console.log("[TeeCraft API] Shutting down gracefully...");
    clearInterval(expireTimer);
    await p3Service.stopWorker();
    server.close(() => process.exit(0));
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startServer().catch((err) => {
  console.error("[TeeCraft API] Fatal boot error:", err);
  process.exit(1);
});
