const subscribers = {};

export const on = (event, callback) => {
  (subscribers[event] = subscribers[event] || []).push(callback);
  return () => {
    // unsubscribe
    subscribers[event] = subscribers[event].filter((cb) => cb !== callback);
  };
};

export const emit = (event, data) => {
  (subscribers[event] || []).forEach((cb) => cb(data));
};
