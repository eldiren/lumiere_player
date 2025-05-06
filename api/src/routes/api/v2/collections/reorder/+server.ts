import { reorderCollectionInputSchema } from "$lib/interfaces/types";
import { ZodError } from "zod";
import type { RequestHandler } from "./$types";
import { reorderCollection } from "$lib/server/models/Media";

export const POST: RequestHandler = async (event) => {
  const userID = event.locals.session?.userId ? event.locals.session.userId : "";

  if (!userID) {
    return new Response(JSON.stringify({ errors: ["Unauthorized, not logged in"] }), {
      headers: { "Content-Type": "application/json" },
      status: 400
    });
  }

  try {
    const body = reorderCollectionInputSchema.parse(await event.request.json());
    const media = await reorderCollection(
      body.collection,
      body.mediaID,
      body.destinationOrder,
      body.after
    );

    return new Response(JSON.stringify(media), {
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
