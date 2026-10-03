// The player is an offline-first client: its state lives in the browser (a LokiJS mirror in
// IndexedDB, preferences in localStorage/sessionStorage) and the media element is created
// up front, so none of it can render on the server. Everything in this group is client-only.
export const ssr = false;
