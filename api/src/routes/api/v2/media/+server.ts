import { ZodError } from "zod";
import type { RequestHandler } from "./$types";
import { addMediaPost, getMedia } from "$lib/server/models/Media";

export const GET: RequestHandler = async (event) => {
  const userID = event.locals.session?.userId ? event.locals.session.userId : "";

  if (!userID) {
    return new Response(JSON.stringify({ errors: ["Unauthorized, not logged in"] }), {
      headers: { "Content-Type": "application/json" },
      status: 400
    });
  }

  const body = {
    mediaID: event.url.searchParams.get("mediaID")
  };

  if (!body.mediaID) {
    return new Response(JSON.stringify({ errors: ["mediaID missing"] }), {
      headers: { "Content-Type": "application/json" },
      status: 400
    });
  }

  try {
    const media = await getMedia(userID, body.mediaID);

    return new Response(JSON.stringify(media), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    if (err instanceof Error) {
      return new Response(JSON.stringify({ errors: [err.message] }), {
        headers: { "Content-Type": "application/json" },
        status: 400
      });
    }
  }

  return new Response(JSON.stringify({ errors: ["Unknown"] }), {
    headers: { "Content-Type": "application/json" },
    status: 400
  });
};

export const POST: RequestHandler = async (event) => {
  const body = await event.request.json();

  const contentType = event.request.headers.get("content-type");
  const contentLength = event.request.headers.get("content-length");

  if (!contentType || !contentLength) {
    return new Response(JSON.stringify({ errors: ["Unknown"] }), {
      headers: { "Content-Type": "application/json" },
      status: 400
    });
  }

  try {
    addMediaPost(body.Key, contentType, Number(contentLength));
  } catch (err) {
    if (err instanceof ZodError) {
      return new Response(JSON.stringify({ errors: err.errors.map((e) => e.message) }), {
        headers: { "Content-Type": "application/json" },
        status: 400
      });
    }
  }

  return new Response(JSON.stringify({ errors: ["Unknown"] }), {
    headers: { "Content-Type": "application/json" },
    status: 400
  });
};
