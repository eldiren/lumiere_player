import { getUsers } from "$lib/server/models/User";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async (event) => {
  const userID = event.locals.session?.userId ? event.locals.session.userId : "";

  if (!userID) {
    return new Response(JSON.stringify({ errors: ["Unauthorized, not logged in"] }), {
      headers: { "Content-Type": "application/json" },
      status: 400
    });
  }

  try {
    const users = await getUsers(userID);

    return new Response(JSON.stringify(users), {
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
