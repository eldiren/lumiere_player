import {
  addMediaToCollectionInputSchema,
  getCollectionMediaInputSchema
} from "$lib/interfaces/types";
import { addToCollection, getCollectionMedia } from "$lib/server/models/Media";
import { ZodError } from "zod";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async (event) => {
  const userID = event.locals.session?.userId ? event.locals.session.userId : "";
  const id = event.url.searchParams.get("id");
  const name = event.url.searchParams.get("name");
  const mediaType = event.url.searchParams.get("mediaType");
  const mediaID = event.url.searchParams.get("mediaID");

  if (!userID) {
    return new Response(JSON.stringify({ errors: ["Unauthorized, not logged in"] }), {
      headers: { "Content-Type": "application/json" },
      status: 400
    });
  }

  try {
    const body = getCollectionMediaInputSchema.parse({
      collection: {
        id,
        name,
        mediaType
      },
      limit: event.url.searchParams.get("limit"),
      mediaID
    });
    const media = await getCollectionMedia(userID, body.collection, body.limit, body.mediaID);

    return new Response(JSON.stringify(media), {
      headers: { "Content-Type": "application/json" },
      status: 200
    });
  } catch (err) {
    if (err instanceof ZodError) {
      return new Response(JSON.stringify({ errors: err.errors.map((e) => e.message) }), {
        headers: { "Content-Type": "application/json" },
        status: 400
      });
    } else if (err instanceof Error) {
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
  const userID = event.locals.session?.userId ? event.locals.session.userId : "";

  if (!userID) {
    return new Response(JSON.stringify({ errors: ["Unauthorized, not logged in"] }), {
      headers: { "Content-Type": "application/json" },
      status: 400
    });
  }

  try {
    const body = addMediaToCollectionInputSchema.parse(await event.request.json());
    const media = await addToCollection(body.mediaID, body.collectionID, body.position);

    return new Response(JSON.stringify(media), {
      headers: { "Content-Type": "application/json" },
      status: 200
    });
  } catch (err) {
    if (err instanceof ZodError) {
      return new Response(JSON.stringify({ errors: err.errors.map((e) => e.message) }), {
        headers: { "Content-Type": "application/json" },
        status: 400
      });
    } else if (err instanceof Error) {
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
