import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../config/env.js";
import { hmacSha256Hex, safeCompareHex } from "./crypto.js";
import { query } from "./db.js";

export const s3Client = new S3Client({
  endpoint: env.s3Endpoint,
  region: env.s3Region,
  forcePathStyle: true,
  credentials: {
    accessKeyId: env.s3AccessKey,
    secretAccessKey: env.s3SecretKey,
  },
});

const s3PresignClient =
  env.s3PublicEndpoint && env.s3PublicEndpoint !== env.s3Endpoint
    ? new S3Client({
        endpoint: env.s3PublicEndpoint,
        region: env.s3Region,
        forcePathStyle: true,
        credentials: {
          accessKeyId: env.s3AccessKey,
          secretAccessKey: env.s3SecretKey,
        },
      })
    : s3Client;

let blobTableInitialized = false;

async function ensureBlobTable() {
  if (blobTableInitialized) return;
  await query(`
    CREATE TABLE IF NOT EXISTS media_object_store (
      bucket TEXT NOT NULL,
      object_key TEXT NOT NULL,
      content_type TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      data BYTEA NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (bucket, object_key)
    );
  `);
  blobTableInitialized = true;
}

export function signStorageToken(key: string, expUnixSec: number): string {
  return hmacSha256Hex(env.jwtSecret, `storage:${key}:${expUnixSec}`);
}

export function verifySignedStorageToken(key: string, expUnixSec: number, sig: string): boolean {
  if (!key || !Number.isFinite(expUnixSec) || expUnixSec < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expected = signStorageToken(key, expUnixSec);
  return safeCompareHex(sig, expected);
}

async function putBlobInPostgres(
  bucket: string,
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  await ensureBlobTable();
  await query(
    `INSERT INTO media_object_store (bucket, object_key, content_type, byte_size, data)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (bucket, object_key) DO UPDATE SET
       content_type = EXCLUDED.content_type,
       byte_size = EXCLUDED.byte_size,
       data = EXCLUDED.data,
       created_at = NOW()`,
    [bucket, key, contentType, body.byteLength, body],
  );
}

async function readBlobFromPostgres(
  bucket: string,
  key: string,
): Promise<{ body: Buffer; contentType: string } | null> {
  await ensureBlobTable();
  const res = await query<{ data: Buffer; content_type: string }>(
    `SELECT data, content_type FROM media_object_store WHERE bucket = $1 AND object_key = $2`,
    [bucket, key],
  );
  if (!res.rows[0]) return null;
  return {
    body: Buffer.from(res.rows[0].data),
    contentType: res.rows[0].content_type || "application/octet-stream",
  };
}

export async function uploadPrivateObject(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  if (env.storageDriver === "postgres") {
    await putBlobInPostgres(env.s3PrivateBucket, key, body, contentType);
    return;
  }
  await s3Client.send(
    new PutObjectCommand({
      Bucket: env.s3PrivateBucket,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
}

export async function uploadPublicObject(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  if (env.storageDriver === "postgres") {
    await putBlobInPostgres(env.s3PublicBucket, key, body, contentType);
    return;
  }
  await s3Client.send(
    new PutObjectCommand({
      Bucket: env.s3PublicBucket,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
}

async function readObjectFromBucket(
  bucket: string,
  key: string,
): Promise<{ body: Buffer; contentType: string } | null> {
  if (env.storageDriver === "postgres") {
    return readBlobFromPostgres(bucket, key);
  }
  try {
    const out = await s3Client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );
    if (!out.Body) return null;
    const bytes = await out.Body.transformToByteArray();
    return {
      body: Buffer.from(bytes),
      contentType: out.ContentType || "application/octet-stream",
    };
  } catch {
    return null;
  }
}

export async function getPrivateObject(key: string) {
  return readObjectFromBucket(env.s3PrivateBucket, key);
}

export async function getPublicObject(key: string) {
  return readObjectFromBucket(env.s3PublicBucket, key);
}

export async function objectExistsInPrivateBucket(key: string): Promise<boolean> {
  if (env.storageDriver === "postgres") {
    await ensureBlobTable();
    const res = await query(
      `SELECT 1 FROM media_object_store WHERE bucket = $1 AND object_key = $2`,
      [env.s3PrivateBucket, key],
    );
    return res.rows.length > 0;
  }
  try {
    await s3Client.send(
      new HeadObjectCommand({
        Bucket: env.s3PrivateBucket,
        Key: key,
      }),
    );
    return true;
  } catch {
    return false;
  }
}

/** Generate a SigV4 presigned GET URL (S3/MinIO/R2) or HMAC-signed API URL (Postgres blob store). */
export async function getSignedPrivateUrl(
  key: string,
  expiresInSeconds = 900,
  publicEndpointOverride?: string,
): Promise<{ url: string; expiresAt: string; expiresInSeconds: number }> {
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
  if (env.storageDriver === "postgres") {
    const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const sig = signStorageToken(key, exp);
    const baseUrl = (publicEndpointOverride || env.apiPublicUrl || "").replace(/\/+$/, "");
    const pathUrl = `/api/storage/signed?key=${encodeURIComponent(key)}&exp=${exp}&sig=${sig}`;
    return { url: baseUrl ? `${baseUrl}${pathUrl}` : pathUrl, expiresAt, expiresInSeconds };
  }

  const signer =
    publicEndpointOverride && publicEndpointOverride !== env.s3Endpoint
      ? new S3Client({
          endpoint: publicEndpointOverride,
          region: env.s3Region,
          forcePathStyle: true,
          credentials: {
            accessKeyId: env.s3AccessKey,
            secretAccessKey: env.s3SecretKey,
          },
        })
      : s3PresignClient;
  const command = new GetObjectCommand({
    Bucket: env.s3PrivateBucket,
    Key: key,
  });
  const url = await getSignedUrl(signer, command, {
    expiresIn: expiresInSeconds,
  });
  return { url, expiresAt, expiresInSeconds };
}
