import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { createApp, isOriginAllowed } from "../src/app.js";
import { ensureDatabaseInitialized } from "../src/infra/db-bootstrap.js";
import { pool, query } from "../src/infra/db.js";
import {
  signStorageToken,
  uploadPrivateObject,
  verifySignedStorageToken,
} from "../src/infra/minio.js";
import { redis } from "../src/infra/redis.js";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

let apiBase = "";
let apiServer: http.Server | null = null;
let container: ReturnType<typeof createApp>;

describe("TeeCraft Stage F Free Cloud Deploy (Cloudflare Pages + Render + Neon + Postgres Blob Store)", () => {
  before(async () => {
    container = createApp();
    await new Promise<void>((resolve) => {
      apiServer = container.app.listen(0, "127.0.0.1", () => {
        const addr = apiServer!.address();
        const port = typeof addr === "object" && addr ? addr.port : 0;
        apiBase = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await query(`DELETE FROM media_object_store WHERE object_key LIKE 'stage-f/%'`).catch(() => {});
    await container.p3Service.stopWorker();
    if (apiServer) {
      apiServer.closeAllConnections?.();
      await new Promise<void>((resolve) => apiServer!.close(() => resolve()));
    }
    await pool.end();
    redis.disconnect();
  });

  test("F1. CORS wildcard matching allows Cloudflare Pages preview/prod domains & rejects unknown domains", () => {
    const patterns = ["https://*.pages.dev", "https://teecraft.vn"];
    assert.equal(isOriginAllowed("https://teecraft-web.pages.dev", patterns, true), true);
    assert.equal(isOriginAllowed("https://abc123.teecraft-web.pages.dev", patterns, true), true);
    assert.equal(isOriginAllowed("https://teecraft.vn", patterns, true), true);
    assert.equal(isOriginAllowed("http://teecraft-web.pages.dev", patterns, true), false);
    assert.equal(isOriginAllowed("https://evil-pages.dev", patterns, true), false);
    assert.equal(isOriginAllowed("http://localhost:5173", patterns, true), false);
    assert.equal(isOriginAllowed("http://localhost:5173", patterns, false), true);
  });

  test("F2. Idempotent DB bootstrap & HMAC signed storage route (/api/storage/signed)", async () => {
    const bootstrapRes = await ensureDatabaseInitialized();
    assert.equal(bootstrapRes.seededFreshSchema, false);
    assert.ok(Array.isArray(bootstrapRes.appliedMigrations));

    // Verify signed URL token validation + streaming + tamper/expiry rejection
    const key = `stage-f/test-${Date.now()}.png`;
    await uploadPrivateObject(key, PNG_1X1, "image/png");

    const futureExp = Math.floor(Date.now() / 1000) + 300;
    const validSig = signStorageToken(key, futureExp);
    assert.equal(verifySignedStorageToken(key, futureExp, validSig), true);
    assert.equal(verifySignedStorageToken(key, futureExp - 400, validSig), false);
    assert.equal(verifySignedStorageToken(key, futureExp, "0".repeat(64)), false);

    const okRes = await fetch(
      `${apiBase}/api/storage/signed?key=${encodeURIComponent(key)}&exp=${futureExp}&sig=${validSig}`,
    );
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get("content-type"), "image/png");
    assert.equal(okRes.headers.get("access-control-allow-origin"), "*");

    const badSigRes = await fetch(
      `${apiBase}/api/storage/signed?key=${encodeURIComponent(key)}&exp=${futureExp}&sig=deadbeef`,
    );
    assert.equal(badSigRes.status, 403);

    const traversalRes = await fetch(
      `${apiBase}/api/storage/signed?key=${encodeURIComponent("../secret.png")}&exp=${futureExp}&sig=${validSig}`,
    );
    assert.equal(traversalRes.status, 400);
  });

  test("F3. STORAGE_DRIVER=postgres & EMBEDDED_MOCK_PARTNER=true work without MinIO/S3 or external factory", async () => {
    const stamp = Date.now();
    const probeScript = `
      import assert from "node:assert/strict";
      import { createApp } from "./src/app.js";
      import { env } from "./src/config/env.js";
      import { getPublicObject, getSignedPrivateUrl, uploadPrivateObject, uploadPublicObject } from "./src/infra/minio.js";
      import { pool } from "./src/infra/db.js";
      import { redis } from "./src/infra/redis.js";

      assert.equal(env.storageDriver, "postgres");
      assert.equal(env.allowSandboxPayment, true);
      assert.equal(env.embeddedMockPartner, true);

      const png = Buffer.from("${PNG_1X1.toString("base64")}", "base64");
      const privKey = "stage-f/pg-priv-${stamp}.png";
      const pubKey = "scraped/stage-f-pg-pub-${stamp}.png";
      await uploadPrivateObject(privKey, png, "image/png");
      await uploadPublicObject(pubKey, png, "image/png");
      const fetchedPub = await getPublicObject(pubKey);
      assert.ok(fetchedPub && fetchedPub.body.byteLength === png.byteLength);

      const { app, p3Service } = createApp();
      const server = app.listen(0, "127.0.0.1");
      await new Promise((r) => server.once("listening", r));
      const port = server.address().port;

      const signed = await getSignedPrivateUrl(privKey, 300, "http://127.0.0.1:" + port);
      assert.ok(signed.url.includes("/api/storage/signed?key="));
      const streamRes = await fetch(signed.url);
      assert.equal(streamRes.status, 200);
      assert.equal((await streamRes.arrayBuffer()).byteLength, png.byteLength);

      const pubMediaRes = await fetch("http://127.0.0.1:" + port + "/api/media/" + pubKey);
      assert.equal(pubMediaRes.status, 200);

      const mockOrderRes = await fetch("http://127.0.0.1:" + port + "/mock-partner-sandbox/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ production_order_id: "stage-f-po-${stamp}" }),
      });
      assert.equal(mockOrderRes.status, 202);

      await pool.query("DELETE FROM media_object_store WHERE object_key LIKE '%stage-f%'");
      await p3Service.stopWorker();
      await new Promise((r) => server.close(r));
      await pool.end();
      redis.disconnect();
    `;

    const exitCode = await new Promise<number>((resolve, reject) => {
      const child = spawn(process.execPath, ["--import", "tsx", "-e", probeScript], {
        cwd: path.resolve(process.cwd()),
        env: {
          ...process.env,
          NODE_ENV: "production",
          STORAGE_DRIVER: "postgres",
          ALLOW_SANDBOX_PAYMENT: "true",
          EMBEDDED_MOCK_PARTNER: "true",
          JWT_SECRET: "stage_f_test_jwt_secret_1234567890",
          VNPAY_HASH_SECRET: "stage_f_test_vnpay_secret_1234567890",
          PARTNER_WEBHOOK_SECRET: "stage_f_test_partner_secret_1234567890",
          THREEPL_WEBHOOK_SECRET: "stage_f_test_3pl_secret_1234567890",
          BULL_QUEUE_NAME: "teecraft-production-dispatch-test",
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let errOut = "";
      child.stderr.on("data", (d) => {
        errOut += d.toString();
      });
      child.on("close", (code) => {
        if (code !== 0) {
          console.error("[Stage F Subprocess stderr]", errOut);
        }
        resolve(code ?? 1);
      });
      child.on("error", reject);
    });

    assert.equal(exitCode, 0);

    // Check SPA Cloudflare Pages _redirects and Render blueprint files exist
    const rootDir = path.resolve(process.cwd(), "..");
    assert.ok(fs.existsSync(path.join(rootDir, "render.yaml")));
    assert.ok(fs.existsSync(path.join(rootDir, "teecraft-web-app/public/_redirects")));
  });
});
