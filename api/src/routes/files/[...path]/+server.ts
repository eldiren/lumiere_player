import { error, redirect, type RequestHandler } from "@sveltejs/kit";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { makeS3Client, storageBucket } from "$lib/server/util/storage";

// Authenticated access to a private bucket. Point STORAGE_URL at `<api origin>/files` and
// addLocation() emits stable `/files/<bucket>/<key>` URLs; each request checks the session
// and is redirected to a short-lived presigned URL, so the bytes (and Range requests for
// seeking) go straight to the storage service rather than through the API.
const EXPIRES_IN = 60 * 60;
const s3 = makeS3Client();

export const GET: RequestHandler = async ({ params, locals, setHeaders }) => {
  if (!locals.user) error(401, "Not logged in");

  // path = "<bucket>/<key>"; only the configured bucket is served.
  const [bucket, ...rest] = (params.path ?? "").split("/");
  const key = rest.join("/");
  if (bucket !== storageBucket() || !key) error(404, "Not found");

  const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: key }), {
    expiresIn: EXPIRES_IN
  });

  // The redirect target is per-user and expires, so it must not be shared or outlive it.
  setHeaders({ "Cache-Control": `private, max-age=${EXPIRES_IN - 60}` });
  redirect(302, url);
};
