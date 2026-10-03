import axios, { AxiosError, type AxiosResponse } from "axios";
import { currentUser } from "$lib/stores/app.svelte";
import { print, type DocumentNode } from "graphql";
import { emptyUser, type User } from "$lib/interfaces/user";
import { registerProbe, reportReachable, reportUnreachable } from "$lib/client/connectivity";
import { readStorage, removeStorage } from "$lib/client/storage";

// The web client is served by the API itself, so GraphQL is always same-origin.
const GRAPHQL_ENDPOINT = "/api/v1/graphql";

// A hung socket never rejects on its own, so an unreachable server would otherwise look
// like a request that is merely slow. Well above any real GraphQL response time.
const REQUEST_TIMEOUT = 60_000;

/**
 * Thrown when a request never reached the API — no network, DNS failure, timeout, reset
 * connection — or came back with a status worth retrying (5xx from the server or a proxy
 * in front of it, 429 rate limiting).
 *
 * This is the signal the offline queue keys off: a `NetworkError` means "try again later",
 * anything else is an application error that would fail identically on every replay.
 *
 * `status` separates the two halves, and the queue treats them very differently. Absent
 * means nothing answered, so nothing else in the queue can get through either. Present
 * means a server answered and rejected *this* request — a gateway 502, or an older API
 * that chokes on a mutation a newer client sent — which says nothing about the entries
 * behind it and must not be retried without a bound.
 */
export class NetworkError extends Error {
  readonly offline = true;
  readonly status?: number;

  constructor(
    message = JSON.stringify({ general: "Offline or network error" }, null, 2),
    status?: number
  ) {
    super(message);
    this.name = "NetworkError";
    this.status = status;
  }
}

export const isNetworkError = (err: unknown): err is NetworkError =>
  err instanceof NetworkError || (err as { offline?: boolean } | null)?.offline === true;

/**
 * A `NetworkError` where nothing answered at all — as opposed to one carrying a status,
 * which means a reachable server turned the request down.
 */
export const isUnreachableError = (err: unknown): err is NetworkError =>
  isNetworkError(err) && (err as NetworkError).status === undefined;

/**
 * Thrown when the API rejected the request because the session is gone. Like a
 * `NetworkError` this is worth retrying — but only once the user has signed back in, so
 * the offline queue holds its entries rather than spending retries on them.
 */
export class AuthError extends Error {
  readonly unauthenticated = true;

  constructor(message = JSON.stringify({ general: "Unauthenticated" }, null, 2)) {
    super(message);
    this.name = "AuthError";
  }
}

export const isAuthError = (err: unknown): err is AuthError =>
  err instanceof AuthError ||
  (err as { unauthenticated?: boolean } | null)?.unauthenticated === true;

// No response at all: offline, DNS failure, timeout, connection reset, blocked by CORS.
// This is the only case that says anything about the connection itself.
const isUnreachable = (err: unknown) => err instanceof AxiosError && !err.response;

// Worth replaying later: unreachable, or a status that is about the server's current
// state rather than about the request (5xx from the API or a proxy, 429 rate limiting).
const isRetryable = (err: unknown) => {
  if (!(err instanceof AxiosError)) return false;
  if (!err.response) return true;

  return err.response.status >= 500 || err.response.status === 429;
};

export const fetchGraphQL = async <TData, TVars>(
  query: DocumentNode,
  variables?: TVars
): Promise<TData> => {
  const api = axios.create({
    baseURL: GRAPHQL_ENDPOINT,
    withCredentials: true,
    timeout: REQUEST_TIMEOUT
  });

  let res:
    | AxiosResponse<
        {
          data: TData;
          errors?: any[];
        },
        any
      >
    | undefined;

  try {
    res = await api.post<{ data: TData; errors?: any[] }>("", {
      query: print(query),
      variables
    });
  } catch (err) {
    if (isRetryable(err)) {
      // A 5xx/429 came from a server we did reach, so don't tell the app it is offline —
      // it just means this request should be tried again later.
      if (isUnreachable(err)) {
        reportUnreachable();

        // Keep the session alive from the cached user so an offline reload stays in the
        // app instead of bouncing to the login screen.
        currentUser.set(readStorage<User | null>("user", null) ?? emptyUser);

        throw new NetworkError();
      }

      reportReachable();

      const status = (err as AxiosError).response!.status;

      throw new NetworkError(
        JSON.stringify({ general: `Server error (${status})` }, null, 2),
        status
      );
    }

    throw new Error(JSON.stringify({ general: (err as Error)?.message || "Unknown" }, null, 2));
  }

  // The request completed — whatever the payload says, the API is reachable.
  reportReachable();

  if (!res) throw new Error(JSON.stringify({ general: "Unknown" }, null, 2));
  if (res.data.errors) {
    if (res.data.errors[0].extensions?.code === "UNAUTHENTICATED") {
      currentUser.set(emptyUser);
      removeStorage("user");

      throw new AuthError();
    }

    if (res.data.errors[0].extensions?.validationErrors) {
      throw new Error(
        JSON.stringify(
          res.data.errors[0].extensions?.validationErrors?.reduce(
            (acc: { [x: string]: string }, v: { path: string; message: string }) => {
              acc[v.path] = v.message;
              return acc;
            },
            {}
          ),
          null,
          2
        )
      );
    } else {
      throw new Error(JSON.stringify({ general: res.data.errors[0].message }, null, 2));
    }
  }

  return res.data.data;
};

// The reachability probe: an unauthenticated introspection of the root type, small enough
// to run repeatedly on a backoff and independent of whether the user is logged in.
registerProbe(async () => {
  await axios.get(GRAPHQL_ENDPOINT, {
    params: { query: "{__typename}" },
    withCredentials: true,
    timeout: 8_000,
    // Any HTTP answer at all proves the server is there; only a transport failure should
    // reject. Without this a 4xx/5xx would leave the app stuck offline forever.
    validateStatus: () => true
  });
});
