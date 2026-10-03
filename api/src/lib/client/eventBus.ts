import type { AddPlayMutationVars } from "$lib/interfaces/media";

type EventMap = {
  uploadComplete: { notificationId: string };
  dbLoaded: object;
  addPlay: AddPlayMutationVars;
};

type EventKey = keyof EventMap;
type EventCallback<K extends EventKey> = (data: EventMap[K]) => void;

// The payload is only checked at the `on`/`emit` boundary; inside the registry every
// list has to share one type so it can be indexed by a generic key.
type AnyEventCallback = (data: EventMap[EventKey]) => void;

const subscribers: Record<string, AnyEventCallback[]> = {};

export const on = <K extends EventKey>(event: K, callback: EventCallback<K>) => {
  (subscribers[event] ??= []).push(callback as AnyEventCallback);
  return () => {
    // unsubscribe
    subscribers[event] = (subscribers[event] ?? []).filter((cb) => cb !== callback);
  };
};

export const emit = <K extends EventKey>(event: K, data: EventMap[K]) => {
  (subscribers[event] ?? []).forEach((cb) => cb(data));
};
