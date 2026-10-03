// Persistent artwork cache.
//
// Artwork URLs are stable per media item (path-based under STORAGE_URL), so once an image has been
// fetched it never needs to be re-downloaded for an existing DB item. We persist the bytes in the
// Cache Storage API (survives reloads, no IndexedDB/Loki bloat) and hand out object URLs that are
// memoised per-session so repeated renders of the same artwork are instant.
//
// Requires the storage origin to allow CORS (the artwork is read via fetch). If CORS is blocked or
// the API is unavailable we transparently fall back to the original URL — no caching, no regression.

const CACHE_NAME = "lumiere-artwork-v1";

// url -> resolved src (object URL on success, original url on failure). Prevents refetching within a
// session and serves as the failure memo so a CORS-blocked URL is only attempted once.
const resolved = new Map<string, string>();

const supported = typeof caches !== "undefined";

export async function cachedArtwork(url: string): Promise<string> {
  // Bundled fallback assets resolve to local paths, not http(s) — nothing to cache.
  if (!url || !/^https?:/.test(url)) return url;

  const memo = resolved.get(url);
  if (memo) return memo;

  if (!supported) return url;

  try {
    const cache = await caches.open(CACHE_NAME);
    let res = await cache.match(url);

    if (!res) {
      const net = await fetch(url, { mode: "cors" });
      if (!net.ok) {
        resolved.set(url, url);
        return url;
      }
      // Store a clone; the original is consumed below.
      cache.put(url, net.clone()).catch(() => {});
      res = net;
    }

    const objectUrl = URL.createObjectURL(await res.blob());
    resolved.set(url, objectUrl);
    return objectUrl;
  } catch {
    resolved.set(url, url);
    return url;
  }
}
