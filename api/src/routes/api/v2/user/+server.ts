import { registerInputSchema, userInfoInputSchema } from "$lib/interfaces/types";
import { ZodError } from "zod";
import type { RequestHandler } from "./$types";
import { auth } from "$lib/server/auth";
import { getUserInfo } from "$lib/server/models/User";

export const GET: RequestHandler = async (event) => {
  const userID = event.locals.session?.userId ? event.locals.session.userId : "";

  if (!userID) {
    return new Response(JSON.stringify({ errors: ["Unauthorized, not logged in"] }), {
      headers: { "Content-Type": "application/json" },
      status: 400
    });
  }
  try {
    const body = userInfoInputSchema.parse({
      id: event.url.searchParams.get("id"),
      username: event.url.searchParams.get("username")
    });

    const userInfo = await getUserInfo(body.id, body.username);

    return new Response(JSON.stringify(userInfo), {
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
  const body = await event.request.json();

  try {
    registerInputSchema.parse(body);

    const loginBody: {
      name: string;
      email: string;
      username: undefined | string;
      password: string;
      profileimg: string;
      role: number[];
    } = {
      name: "",
      email: "",
      username: undefined,
      password: body.password,
      profileimg: "",
      role: []
    };

    loginBody["email"] = body.email ? body.email : `${body.username}@example.com`;
    if (body.username) loginBody["username"] = body.username;

    return await auth.api.signUpEmail({
      body: loginBody,
      asResponse: true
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
