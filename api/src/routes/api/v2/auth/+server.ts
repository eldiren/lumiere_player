import { authInputSchema } from "$lib/interfaces/types";
import { ZodError } from "zod";
import type { RequestHandler } from "./$types";
import { auth } from "$lib/server/auth";

export const POST: RequestHandler = async (event) => {
  const body = await event.request.json();

  try {
    authInputSchema.parse(body);

    if (body.email)
      return await auth.api.signInEmail({
        body: { email: body.email, password: body.password },
        asResponse: true
      });
    if (body.username)
      return await auth.api.signInUsername({
        body: { username: body.username, password: body.password },
        asResponse: true
      });

    return new Response(JSON.stringify({ errors: ["Unknown"] }), {
      headers: { "Content-Type": "application/json" },
      status: 400
    });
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

export const DELETE: RequestHandler = async (event) => {
  return await auth.api.signOut({ headers: event.request.headers, asResponse: true });
};
