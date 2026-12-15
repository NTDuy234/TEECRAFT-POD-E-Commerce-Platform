import { Redis } from "ioredis";
import { env } from "../config/env.js";

export function createRedisConnection() {
  return new Redis(env.redisUrl, {
    maxRetriesPerRequest: null,
  });
}

export const redis = createRedisConnection();
