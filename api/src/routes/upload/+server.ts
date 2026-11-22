import type { RequestHandler } from "@sveltejs/kit";
import { addMediaPost } from "$lib/server/util/media";

// Bucket notification webhook. The event's `Key` is `<bucket>/<object key>`.
export const POST: RequestHandler = async (event) => {
  let key: unknown;

  try {
    key = (await event.request.json())?.Key;
  } catch {
    return new Response(null, { status: 400 });
  }

  if (typeof key !== "string" || !key) return new Response(null, { status: 400 });

  addMediaPost(key).catch((err) => console.log("Upload: error adding media", key, err));

  return new Response(null, { status: 200 });
};
