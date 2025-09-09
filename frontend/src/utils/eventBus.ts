const subscribers = {};

type EventMap = {
  uploadComplete: { notificationId: string };
};

type EventKey = keyof EventMap;
type EventCallback<K extends EventKey> = (data: EventMap[K]) => void;

export const on = <K extends EventKey>(event: K, callback: EventCallback<K>) => {
  (subscribers[event] = subscribers[event] || []).push(callback);
  return () => {
    // unsubscribe
    subscribers[event] = subscribers[event].filter((cb) => cb !== callback);
  };
};

export const emit = <K extends EventKey>(event: K, data: EventMap[K]) => {
  (subscribers[event] || []).forEach((cb) => cb(data));
};
