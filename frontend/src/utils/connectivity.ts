import { get, writable } from "svelte/store";

/**
 * App-wide connectivity state.
 *
 * `navigator.onLine` on its own is not enough to decide whether the app can talk to the
 * API: it is true behind a captive portal, true on a LAN with no route to the configured
 * server, true while the API itself is down, and in Electron it describes the desktop
 * machine rather than the server the user pointed the app at. So the flag here is fed from
 * two directions — the browser's online/offline events (fast but coarse) and what actually
 * happened to the last API request (slow but authoritative, reported by `fetchGraphQL`).
 *
 * Whenever we believe we are offline, a cheap probe runs on an exponential backoff until
 * the API answers again. That probe — not the browser event — is what flips us back online
 * and wakes the offline mutation queue, so the queue never replays into a dead connection.
 */

const PROBE_MIN_DELAY = 5_000;
const PROBE_MAX_DELAY = 60_000;

// Optimistic at boot: a fresh session should attempt the network before deciding it is
// offline, otherwise a slow interface at startup leaves the app sulking with a full queue.
export const isOnline = writable(typeof navigator === "undefined" ? true : navigator.onLine);

type ReconnectCallback = () => void;

const reconnectCallbacks = new Set<ReconnectCallback>();

let probe: (() => Promise<unknown>) | null = null;
let probeTimer: ReturnType<typeof setTimeout> | null = null;
let probeDelay = PROBE_MIN_DELAY;
let probing = false;

const clearProbe = () => {
  if (probeTimer) {
    clearTimeout(probeTimer);
    probeTimer = null;
  }
};

const scheduleProbe = () => {
  if (!probe || probeTimer) return;

  const delay = probeDelay;
  probeDelay = Math.min(probeDelay * 2, PROBE_MAX_DELAY);

  probeTimer = setTimeout(() => {
    probeTimer = null;
    void runProbe();
  }, delay);
};

const runProbe = async () => {
  // Only ever probe while we think we are offline — an online app already has real
  // requests telling it the truth, and extra round-trips would just be noise.
  if (!probe || probing || get(isOnline)) return;

  // No point burning a request when the OS itself says the interface is down; wait for
  // the `online` event (or the next backoff tick) instead.
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    scheduleProbe();
    return;
  }

  probing = true;

  try {
    await probe();
    setOnline(true);
  } catch {
    scheduleProbe();
  } finally {
    probing = false;
  }
};

const setOnline = (next: boolean) => {
  if (get(isOnline) === next) {
    // Already offline and still failing: make sure a retry stays scheduled.
    if (!next) scheduleProbe();
    return;
  }

  isOnline.set(next);

  if (next) {
    clearProbe();
    probeDelay = PROBE_MIN_DELAY;
    reconnectCallbacks.forEach((cb) => cb());
  } else {
    scheduleProbe();
  }
};

/** Report that a request reached the API. Flips the app online and replays the queue. */
export const reportReachable = () => setOnline(true);

/** Report that a request never reached the API (or failed in a retryable way). */
export const reportUnreachable = () => setOnline(false);

/** Install the request used to test whether the API is back. `fetchGraphQL` owns this. */
export const registerProbe = (fn: () => Promise<unknown>) => {
  probe = fn;

  // An app that booted with the interface already down has nothing scheduled yet, because
  // the offline state came from the initial `navigator.onLine` read rather than a
  // transition. Start the backoff now that there is something to probe with.
  if (!get(isOnline)) scheduleProbe();
};

/** Run `cb` each time the app transitions from offline to online. Returns an unsubscriber. */
export const onReconnect = (cb: ReconnectCallback) => {
  reconnectCallbacks.add(cb);
  return () => reconnectCallbacks.delete(cb);
};

/**
 * Probe now instead of waiting out the backoff. Cheap to call — it is a no-op while the
 * app already believes it is online — so it is safe to hang off user-visible moments like
 * the tab regaining focus.
 */
export const checkConnection = () => {
  clearProbe();
  probeDelay = PROBE_MIN_DELAY;
  return runProbe();
};

if (typeof window !== "undefined") {
  window.addEventListener("offline", () => setOnline(false));

  // `online` only means an interface came back. Confirm the API itself answers before
  // telling the rest of the app it can sync.
  window.addEventListener("online", () => void checkConnection());
  window.addEventListener("focus", () => void checkConnection());

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void checkConnection();
  });
}
