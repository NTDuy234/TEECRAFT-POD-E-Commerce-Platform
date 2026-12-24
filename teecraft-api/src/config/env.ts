import fs from "node:fs";
import path from "node:path";

function loadEnvFileIfPresent() {
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "../.env"),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const raw = fs.readFileSync(file, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

loadEnvFileIfPresent();

const nodeEnv = process.env.NODE_ENV || "development";
const isProd = nodeEnv === "production";
const mailUser = process.env.MAIL_USER?.trim() || "";
const mailHost = process.env.MAIL_HOST?.trim() ||
  (mailUser.endsWith("@gmail.com") ? "smtp.gmail.com" : "localhost");
const gmail = mailHost.toLowerCase() === "smtp.gmail.com";
const mailPort = Number(process.env.MAIL_PORT || (gmail ? 465 :
  mailHost === "localhost" ? process.env.MAILPIT_SMTP_PORT || 1025 : 587));

const INSECURE_DEV_SECRETS = new Set([
  "teecraft_dev_jwt_secret_change_in_prod",
  "teecraft_vnpay_sandbox_secret",
  "whsec_teecraft_demo_secret_1",
  "whsec_teecraft_3pl_secret",
]);

export const env = {
  nodeEnv,
  isProd,
  apiPort: Number(process.env.PORT || process.env.API_PORT || 4000),
  apiPublicUrl: (process.env.API_PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "")
    .trim()
    .replace(/\/+$/, ""),
  databaseUrl:
    process.env.DATABASE_URL ||
    "postgresql://teecraft:teecraft_dev_password@localhost:5432/teecraft_db",
  redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
  storageDriver: ((
    process.env.STORAGE_DRIVER ||
    (process.env.S3_ENDPOINT ? "s3" : isProd ? "postgres" : "s3")
  ).toLowerCase() as "s3" | "postgres"),
  autoInitDb: process.env.AUTO_INIT_DB === "true",
  allowDemoAccounts: process.env.ALLOW_DEMO_ACCOUNTS === "true" || !isProd,
  embeddedMockPartner: process.env.EMBEDDED_MOCK_PARTNER === "true",
  bullmqLowPoll:
    process.env.BULLMQ_LOW_POLL === "true" ||
    (process.env.REDIS_URL || "").startsWith("rediss://") ||
    isProd,
  s3Endpoint: process.env.S3_ENDPOINT || "http://localhost:9000",
  s3PublicEndpoint: process.env.S3_PUBLIC_ENDPOINT || "",
  s3Region: process.env.S3_REGION || "us-east-1",
  s3AccessKey: process.env.MINIO_ROOT_USER || "teecraft_minio",
  s3SecretKey: process.env.MINIO_ROOT_PASSWORD || "teecraft_minio_secret",
  s3PrivateBucket: process.env.MINIO_PRIVATE_BUCKET || "teecraft-private",
  s3PublicBucket: process.env.MINIO_PUBLIC_BUCKET || "teecraft-public",
  mailHost,
  mailPort,
  mailSecure: process.env.MAIL_SECURE ? process.env.MAIL_SECURE === "true" : mailPort === 465,
  mailUser,
  mailPass: gmail ? (process.env.MAIL_PASS || "").replace(/\s/g, "") : process.env.MAIL_PASS || "",
  mailFrom: process.env.MAIL_FROM || (gmail ? `"TeeCraft POD" <${mailUser}>` : '"TeeCraft POD" <no-reply@teecraft.vn>'),
  localMailpit: !isProd && ["localhost", "127.0.0.1", "mailpit"].includes(mailHost)
    && mailPort === Number(process.env.MAILPIT_SMTP_PORT || 1025) && !mailUser,
  mailpitUiPort: Number(process.env.MAILPIT_UI_PORT || 8025),
  jwtSecret: process.env.JWT_SECRET || "teecraft_dev_jwt_secret_change_in_prod",
  vnpayHashSecret: process.env.VNPAY_HASH_SECRET || "teecraft_vnpay_sandbox_secret",
  vnpayTmnCode: process.env.VNPAY_TMN_CODE || "",
  vnpayUrl: process.env.VNPAY_URL || "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
  momoPartnerCode: process.env.MOMO_PARTNER_CODE || "",
  momoAccessKey: process.env.MOMO_ACCESS_KEY || "",
  momoSecretKey: process.env.MOMO_SECRET_KEY || "",
  momoEndpoint: process.env.MOMO_ENDPOINT || "https://test-payment.momo.vn/v2/gateway/api/create",
  vietqrWebhookToken:
    process.env.VIETQR_WEBHOOK_TOKEN || "teecraft_dev_vietqr_webhook_token",
  partnerWebhookSecret:
    process.env.PARTNER_WEBHOOK_SECRET || "whsec_teecraft_demo_secret_1",
  threeplWebhookSecret:
    process.env.THREEPL_WEBHOOK_SECRET || "whsec_teecraft_3pl_secret",
  threeplDefaultCarrier: ((process.env.THREEPL_DEFAULT_CARRIER || "MOCK_3PL").toUpperCase() as
    | "MOCK_3PL"
    | "GHN"
    | "GHTK"),
  ghnToken: process.env.GHN_TOKEN || "",
  ghnShopId: process.env.GHN_SHOP_ID || "",
  ghnApiUrl: process.env.GHN_API_URL || "https://online-gateway.ghn.vn/shiip/public-api/v2",
  ghtkToken: process.env.GHTK_TOKEN || "",
  ghtkApiUrl: process.env.GHTK_API_URL || "https://services.giaohangtietkiem.vn",
  pendingOrderTtlMinutes: Math.max(5, Number(process.env.PENDING_ORDER_TTL_MINUTES || 30)),
  webhookTimeoutMs: Number(process.env.WEBHOOK_TIMEOUT_MS || 15000),
  webhookRetryDelayMs: Number(process.env.WEBHOOK_RETRY_DELAY_MS || 300000),
  mockPartnerBaseUrl:
    process.env.MOCK_PARTNER_BASE_URL || "http://localhost:4010",
  corsOrigins: (
    process.env.CORS_ORIGINS ||
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  allowSandboxPayment:
    process.env.ALLOW_SANDBOX_PAYMENT === "true" ||
    (process.env.ALLOW_SANDBOX_PAYMENT !== "false" && !isProd),
  rateLimitAuthMax: Number(process.env.RATE_LIMIT_AUTH_MAX || (isProd ? 25 : 200)),
  rateLimitOtpMax: Number(process.env.RATE_LIMIT_OTP_MAX || (isProd ? 15 : 100)),
  rateLimitProxyMax: Number(process.env.RATE_LIMIT_PROXY_MAX || (isProd ? 60 : 300)),
};

if (env.isProd) {
  const requiredInProd: Array<[string, string]> = [
    ["JWT_SECRET", env.jwtSecret],
    ["VNPAY_HASH_SECRET", env.vnpayHashSecret],
    ["PARTNER_WEBHOOK_SECRET", env.partnerWebhookSecret],
    ["THREEPL_WEBHOOK_SECRET", env.threeplWebhookSecret],
  ];
  for (const [name, value] of requiredInProd) {
    if (!value || INSECURE_DEV_SECRETS.has(value) || value.length < 16) {
      throw new Error(
        `[Security] ${name} must be configured with a non-default secret (>=16 chars) when NODE_ENV=production.`,
      );
    }
  }
}
