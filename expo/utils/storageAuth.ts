import { MMKV } from "react-native-mmkv";

const preferences = new MMKV({ id: "player-preferences" });

// Media, artwork and subtitles may be served by the API's authenticated `/files` route
// (private bucket), which needs the session cookie. Native players, images and downloads
// don't share the axios cookie jar, so attach it explicitly — but only to the API's own
// origin, never to third-party URLs (YouTube thumbnails, cover-art services, ...).
export const storageAuthHeaders = (url: string | null | undefined): Record<string, string> => {
  if (!url) return {};
  const apiUrl = preferences.getString("apiUrl");
  if (!apiUrl) return {};

  let sameOrigin = false;
  try {
    sameOrigin = new URL(url).origin === new URL(apiUrl).origin;
  } catch {
    return {};
  }
  if (!sameOrigin) return {};

  try {
    const cookie = JSON.parse(preferences.getString("cookie") ?? "null") as {
      data?: string[];
    } | null;
    return cookie?.data?.[0] ? { Cookie: cookie.data[0] } : {};
  } catch {
    return {};
  }
};

// `{ uri, headers }` image/video source for a possibly-authenticated storage URL.
export const authSource = (uri: string) => {
  const headers = storageAuthHeaders(uri);
  return Object.keys(headers).length ? { uri, headers } : { uri };
};
