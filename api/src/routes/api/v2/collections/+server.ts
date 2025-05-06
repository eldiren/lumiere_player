import type { RequestHandler } from "./$types";
import { addCollectionInputSchema, getCollectionInputSchema } from "$lib/interfaces/types";
import { getCollections, addCollection, deleteCollection } from "$lib/server/models/Media";
import { ZodError } from "zod";

export const GET: RequestHandler = async (event) => {
  const userID = event.locals.session?.userId ? event.locals.session.userId : "";

  const body = {
    types:
      event.url.searchParams
        .get("types")
        ?.split(",")
        .map((t) => Number(t)) || [],
    limit: Number(event.url.searchParams.get("limit")) || 0,
    offset: Number(event.url.searchParams.get("offset")) || 0
  };

  if (!userID) {
    return new Response(JSON.stringify({ errors: ["Unauthorized, not logged in"] }), {
      headers: { "Content-Type": "application/json" },
      status: 400
    });
  }

  try {
    getCollectionInputSchema.parse(body);

    const playlists = await getCollections(body.types, userID, body.limit, body.offset);

    return new Response(JSON.stringify(playlists), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    console.log(err);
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

  const body = await event.request.json();

  try {
    addCollectionInputSchema.parse(body);
    const collection = await addCollection(body.name, body.type);

    return new Response(JSON.stringify(collection), {
      headers: { "Content-Type": "application/json" }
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

export const DELETE: RequestHandler = async (event) => {
  const userID = event.locals.session?.userId ? event.locals.session.userId : "";

  if (!userID) {
    return new Response(JSON.stringify({ errors: ["Unauthorized, not logged in"] }), {
      headers: { "Content-Type": "application/json" },
      status: 400
    });
  }

  const body = await event.request.json();

  try {
    const result = await deleteCollection(body.mediaID, body.collectionID);

    return new Response(JSON.stringify(result), {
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
