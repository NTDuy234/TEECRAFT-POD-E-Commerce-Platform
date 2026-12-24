import { Redis } from "ioredis";
import { env } from "../config/env.js";

export function createRedisConnection() {
  const isTls = env.redisUrl.startsWith("rediss://");
  const client = new Redis(env.redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
  });
  client.on("error", (err) => {
    console.error("[TeeCraft Redis] Connection error:", err.message);
  });
  return client;
}

export const redis = createRedisConnection();
