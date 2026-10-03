import { writable, type Writable } from "svelte/store";

// Every web preference lives in Web Storage: `local` for settings that should outlast the
// tab (volume, repeat mode, tokens), `session` for view state that only makes sense while
// this tab is open. Storage can be missing or throw (private mode, blocked site data,
// quota), so every access is guarded and the store falls back to its in-memory value.
type Area = "local" | "session";

const area = (which: Area): Storage | null => {
  try {
    return which === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
};

export const readStorage = <T>(key: string, fallback: T, which: Area = "local"): T => {
  try {
    const raw = area(which)?.getItem(key);
    return raw === null || raw === undefined ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
};

export const writeStorage = (key: string, value: unknown, which: Area = "local") => {
  try {
    if (value === undefined) area(which)?.removeItem(key);
    else area(which)?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or unavailable: the in-memory value still applies for this session.
  }
};

export const removeStorage = (key: string, which: Area = "local") => {
  try {
    area(which)?.removeItem(key);
  } catch {
    // Nothing to clear.
  }
};

/** A writable store whose value is mirrored to localStorage (or sessionStorage) as JSON. */
export const persisted = <T>(key: string, initial: T, which: Area = "local"): Writable<T> => {
  const store = writable<T>(readStorage(key, initial, which));

  store.subscribe((value) => writeStorage(key, value, which));

  return store;
};
