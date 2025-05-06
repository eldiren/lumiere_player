import { start_mongo } from "$lib/server/mongo";
import type { Handle } from "@sveltejs/kit";
import { auth } from "$lib/server/auth";
import { svelteKitHandler } from "better-auth/svelte-kit";

export const handle: Handle = async ({ event, resolve }) => {
  const fetchedSession = await auth.api.getSession({ headers: event.request.headers });

  if (fetchedSession) {
    event.locals.session = fetchedSession.session;
    event.locals.user = fetchedSession.user;
  } else {
    event.locals.session = null;
    event.locals.user = null;
  }

  return svelteKitHandler({ event, resolve, auth });
};

await start_mongo();
