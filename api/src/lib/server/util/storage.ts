import { env } from "$env/dynamic/private";
import { S3Client, type ObjectCannedACL } from "@aws-sdk/client-s3";

// The S3 bucket media, artwork and subtitles live in. Defaults to "media" so existing
// deployments keep working without setting S3_BUCKET.
export const storageBucket = () => env.S3_BUCKET || "media";

// Public base every stored (bucket-relative) path is served under: `${STORAGE_URL}/<bucket>`.
// Clients fetch it through the `storagePrefix` query to map URLs back to relative paths.
// For a private bucket, point STORAGE_URL at this API's `/files` route, which checks the
// session and redirects to a short-lived presigned URL.
export const storagePrefix = () => `${env.STORAGE_URL}/${storageBucket()}`;

// Objects are written `public-read` so a public bucket can serve them directly. Services
// that only allow private access may reject the ACL header — set S3_PUBLIC_READ=false.
export const objectAcl = (): { ACL?: ObjectCannedACL } =>
  env.S3_PUBLIC_READ === "false" ? {} : { ACL: "public-read" };

export const makeS3Client = () =>
  new S3Client({
    region: "us-east-1",
    endpoint: env.S3_ENDPOINT!,
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID!,
      secretAccessKey: env.S3_ACCESS_SECRET_KEY!
    }
  });
