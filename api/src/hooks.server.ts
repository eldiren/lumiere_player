import type { Handle } from "@sveltejs/kit";
import { svelteKitHandler } from "better-auth/svelte-kit";
import { auth } from "$lib/server/auth";
import { sequence } from "@sveltejs/kit/hooks";

const authHandle: Handle = async ({ event, resolve }) => {
  if (event.getClientAddress && typeof event.getClientAddress === "function") {
    event.request.headers.set("x-client-ip", event.getClientAddress());
  }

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

export const contentHandle: Handle = async ({ event, resolve }) => {
  return await resolve(event, {
    filterSerializedResponseHeaders: (key) => {
      return key.toLowerCase() === "content-type";
    }
  });
};

export const handle = sequence(authHandle, contentHandle);
