import { readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

process.env.BULL_QUEUE_NAME =
  process.env.BULL_QUEUE_NAME || "teecraft-production-dispatch-test";

// Integration tests must never send OTPs or notifications via the shop's real account.
Object.assign(process.env, {
  MAIL_HOST: "127.0.0.1",
  MAIL_PORT: process.env.MAILPIT_SMTP_PORT || "1025",
  MAIL_SECURE: "false",
  MAIL_USER: "",
  MAIL_PASS: "",
  MAIL_FROM: "TeeCraft Test <no-reply@teecraft.test>",
});

const testDir = join(process.cwd(), "tests");
const testFiles = readdirSync(testDir)
  .filter((name) => name.endsWith(".test.ts"))
  .sort()
  .map((name) => join("tests", name));

const result = spawnSync(
  process.execPath,
  ["--test", "--test-concurrency=1", "--import", "tsx", ...testFiles],
  { stdio: "inherit", env: process.env },
);

process.exit(result.status ?? 1);
