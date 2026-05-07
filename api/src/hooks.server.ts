import type { Handle } from "@sveltejs/kit";
import { svelteKitHandler } from "better-auth/svelte-kit";
import { auth } from "$lib/server/auth";
import { sequence } from "@sveltejs/kit/hooks";
import { env } from "$env/dynamic/private";

const authHandle: Handle = async ({ event, resolve }) => {
  if (event.getClientAddress && typeof event.getClientAddress === "function") {
    event.request.headers.set("x-client-ip", event.getClientAddress());
  }

  const fetchedSession = await auth.api.getSession({ headers: event.request.headers });

  if (fetchedSession) {
    event.locals.session = fetchedSession.session;
    event.locals.user = { ...fetchedSession.user, _id: fetchedSession.user.id };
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

export const corsHandle: Handle = async ({ resolve, event }) => {
  if (event.request.method === "OPTIONS") {
    return new Response(null, {
      headers: {
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, PATCH, OPTIONS",
        "Access-Control-Allow-Origin": env.ORIGIN,
        "Access-Control-Allow-Headers":
          "Authorization,Content-Type,Content-Length,x-client-ip,content-type",
        "Access-Control-Allow-Credentials": "true"
      }
    });
  }

  const response = await resolve(event);

  return response;
};

export const handle = sequence(authHandle, contentHandle, corsHandle);
