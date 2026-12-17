import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../config/env.js";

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

export async function uploadPrivateObject(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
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

/** Generate a SigV4 presigned GET URL with explicit expiration (15m = 900s, 24h = 86400s). */
export async function getSignedPrivateUrl(
  key: string,
  expiresInSeconds = 900,
  publicEndpointOverride?: string,
): Promise<{ url: string; expiresAt: string; expiresInSeconds: number }> {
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
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
  return { url, expiresAt, expiresInSeconds };
}
