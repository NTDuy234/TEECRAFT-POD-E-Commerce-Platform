import { env } from "./config/env.js";
import { createApp } from "./app.js";

const { app, p2Service, p3Service } = createApp();

p3Service.startWorker();

const expireTimer = setInterval(() => {
  void p2Service.expireUnpaidPendingOrders().catch((err) => {
    console.error("[TeeCraft API] PendingOrder expiration error:", err);
  });
}, 5 * 60 * 1000);
expireTimer.unref();

const server = app.listen(env.apiPort, () => {
  console.log(`[TeeCraft API] Listening on http://localhost:${env.apiPort}`);
});

async function shutdown() {
  console.log("[TeeCraft API] Shutting down gracefully...");
  clearInterval(expireTimer);
  await p3Service.stopWorker();
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
