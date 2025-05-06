import { createArtUrls, createMediaUrls } from "$lib/server/models/Media";
import { z } from "zod";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async (event) => {
  const userID = event.locals.session?.userId ? event.locals.session.userId : "";

  if (!userID) {
    return new Response(JSON.stringify({ errors: ["Unauthorized, not logged in"] }), {
      headers: { "Content-Type": "application/json" },
      status: 400
    });
  }

  try {
    const body = z
      .object({
        fileNames: z.array(z.string(), { required_error: "File names are required" })
      })
      .parse(await event.request.json());

    const signedUrls = await createArtUrls(body.fileNames);

    return new Response(JSON.stringify(signedUrls), {
      headers: { "Content-Type": "application/json" },
      status: 200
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
