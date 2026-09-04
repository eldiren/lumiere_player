// Media stored on the user's disk (desktop only) is served by the Electron main
// process over the custom `lofile://` scheme. That scheme is registered as a
// *standard*, CORS-enabled scheme (see registerSchemesAsPrivileged in
// electron/main.ts), so its URLs have to be well formed rather than a native
// path glued onto a prefix: host-less, forward slashes and percent-encoded.
//
// Keep this in sync with `toLocalFileUrl` in electron/utils.ts — the main
// process reverses it with `fileURLToPath` to get the path back.
export const LOCAL_FILE_SCHEME = "lofile";

export const toLocalFileUrl = (filePath: string): string => {
  // Windows paths ("C:\media\a b.mp3") need forward slashes and a leading one,
  // otherwise the drive letter parses as the URL host.
  const posixPath = filePath.replace(/\\/g, "/");
  const absolutePath = posixPath.startsWith("/") ? posixPath : `/${posixPath}`;

  // encodeURI leaves "?" and "#" alone; in a path they would start the query /
  // fragment and silently truncate the filename, so encode them explicitly.
  const encodedPath = encodeURI(absolutePath).replace(/\?/g, "%3F").replace(/#/g, "%23");

  return `${LOCAL_FILE_SCHEME}://${encodedPath}`;
};

// Downloads mirror the server's folder layout on disk: the API serves every file as
// `${STORAGE_URL}/media/<relative-path>` (see `addLocation` in
// api/src/lib/server/util/media.ts), so everything after that bucket segment is the
// path recreated under the local media directory. Deployments that don't carry the
// segment fall back to stripping the storage URL prefix.
//
// Both the downloader and the "is it already on disk?" check go through this, so the
// path a download writes to is exactly the one playback looks for later.
export const serverRelPath = (rawUrl: string, storageUrl: string): string => {
  if (!rawUrl) return "";

  const bucketMarker = "/media/";
  const markerIdx = rawUrl.indexOf(bucketMarker);
  const rel = (
    markerIdx > -1 ? rawUrl.slice(markerIdx + bucketMarker.length) : rawUrl.replace(storageUrl, "")
  ).split(/[?#]/)[0];

  try {
    return decodeURIComponent(rel);
  } catch {
    // Not percent-encoded; use as-is.
    return rel;
  }
};
