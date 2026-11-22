import { Directory, File, Paths } from "expo-file-system";
import Loki from "lokijs";
import { MMKV } from "react-native-mmkv";
import { MediaItemType } from "@/interfaces/types";

// Downloaded media mirrors the server's path layout under this subfolder of the app's
// Documents directory. Two reasons:
//   1. With `UIFileSharingEnabled` / `LSSupportsOpeningDocumentsInPlace` set, this
//      folder is browsable in the Files app, so users can back up or manually add files.
//   2. Only a RELATIVE path (below) is ever persisted in Loki. iOS rotates the app's
//      data-container UUID on reinstall/update/restore, so any stored ABSOLUTE
//      `file://.../<UUID>/Documents/...` URI goes stale and playback silently fails.
//      Rebuilding from the current `Paths.document` avoids that entirely.
export const MEDIA_DIR = "media";

const preferences = new MMKV({ id: "player-preferences" });

// `${STORAGE_URL}/<bucket>` as reported by the API's `storagePrefix` query (fetched in
// AppProvider). Cached in MMKV so offline playback can still resolve downloads.
export const STORAGE_PREFIX_KEY = "storagePrefix";
export const setStoragePrefix = (prefix: string) =>
  preferences.set(STORAGE_PREFIX_KEY, prefix.replace(/\/+$/, ""));

// Used before the prefix is known (or against an older API): the default bucket name.
const DEFAULT_BUCKET_MARKER = "/media/";

// The API serves files as `${STORAGE_URL}/<bucket>/<relative-path>` (see
// api/src/lib/server/util/media.ts `addLocation`). Everything after that prefix is the
// server-relative path we mirror locally.
export const serverRelPath = (remoteUrl: string): string | null => {
  if (!remoteUrl) return null;
  const prefix = preferences.getString(STORAGE_PREFIX_KEY);
  let start: number;
  if (prefix && remoteUrl.startsWith(prefix)) start = prefix.length;
  else {
    const idx = remoteUrl.indexOf(DEFAULT_BUCKET_MARKER);
    if (idx === -1) return null;
    start = idx + DEFAULT_BUCKET_MARKER.length - 1;
  }
  const raw = remoteUrl.slice(start).replace(/^\/+/, "").split(/[?#]/)[0];
  if (!raw) return null;
  return raw
    .split("/")
    .map((seg) => {
      try {
        return decodeURIComponent(seg);
      } catch {
        return seg;
      }
    })
    .join("/");
};

const splitName = (filename: string): { base: string; ext: string } => {
  const dot = filename.lastIndexOf(".");
  if (dot <= 0) return { base: filename, ext: "" };
  return { base: filename.slice(0, dot), ext: filename.slice(dot + 1) };
};

// The relative local path for a media item, mirroring the server dir and appending the
// media id to the basename: `media/<server-dir>/<base>-<id>.<ext>`.
export const localRelPath = (remoteUrl: string, id: string): string | null => {
  const rel = serverRelPath(remoteUrl);
  if (!rel) return null;
  const segments = rel.split("/");
  const filename = segments.pop() as string;
  const { base, ext } = splitName(filename);
  const stamped = ext ? `${base}-${id}.${ext}` : `${base}-${id}`;
  return [MEDIA_DIR, ...segments, stamped].join("/");
};

// Recover the media id embedded before the extension: `<base>-<id>.<ext>` -> `<id>`.
// We always generate `<base>-<id>`, so the id is the segment after the final dash.
export const idFromFilename = (filename: string): string | null => {
  const { base } = splitName(filename);
  const dash = base.lastIndexOf("-");
  if (dash === -1 || dash === base.length - 1) return null;
  return base.slice(dash + 1);
};

// A stored `localLocation` is either the new relative path or a legacy absolute
// `file://` URI written by older builds. Resolve either to a File in the CURRENT
// container.
export const fileForLocation = (localLocation: string): File => {
  if (localLocation.startsWith("file://")) return new File(localLocation);
  return new File(Paths.document, ...localLocation.split("/"));
};

// The playable URI for a stored `localLocation`, resolved against the current container.
export const localUri = (localLocation: string): string => fileForLocation(localLocation).uri;

// Whether the file backing a stored `localLocation` actually exists on disk right now.
export const locationExists = (localLocation: string): boolean => {
  try {
    return fileForLocation(localLocation).exists;
  } catch {
    return false;
  }
};

// A File handle for a relative path under the document directory.
export const localFile = (relPath: string): File => new File(Paths.document, ...relPath.split("/"));

// Create any intermediate directories for a relative path so a download can write there.
export const ensureParentDir = (relPath: string): void => {
  const segments = relPath.split("/");
  segments.pop();
  if (!segments.length) return;
  new Directory(Paths.document, ...segments).create({ intermediates: true, idempotent: true });
};

// Recursively list every file under `Paths.document/media`, returning each file's
// relative path (from the document directory) and its filename.
export const listLocalMediaFiles = (): { relPath: string; filename: string }[] => {
  const out: { relPath: string; filename: string }[] = [];
  const root = new Directory(Paths.document, MEDIA_DIR);
  if (!root.exists) return out;

  const walk = (dir: Directory, prefix: string[]) => {
    for (const entry of dir.list()) {
      if (entry instanceof Directory) {
        walk(entry, [...prefix, entry.name]);
      } else {
        out.push({
          relPath: [MEDIA_DIR, ...prefix, entry.name].join("/"),
          filename: entry.name
        });
      }
    }
  };

  walk(root, []);
  return out;
};

// Work out what a track should play from, and repair its local flag on the way. Run on
// every play, so:
//   - a file already on disk but not flagged — added by hand through the Files app, or
//     downloaded before the container UUID rotated — is found, played locally and
//     flagged, instead of silently streaming;
//   - a flag pointing at a file that has gone is cleared, so the item stops claiming to
//     be offline-ready and can be downloaded again.
// Returns the playable `file://` URI, or null when only the remote URL is usable.
export const resolveLocalMedia = (
  db: Loki | null,
  id: string,
  stored: string | undefined,
  remoteUrl: string | undefined
): string | null => {
  // The stored path first, then where a download of this item would have put the file;
  // that second candidate is also how a legacy absolute path migrates to a relative one.
  const candidates = [stored, remoteUrl ? localRelPath(remoteUrl, id) : null].filter(
    (c): c is string => !!c
  );

  const found = candidates.find((c) => locationExists(c)) ?? null;

  // Only write to Loki when the flag actually disagrees with what is on disk.
  if (db && (stored ?? null) !== found) {
    const coll = db.getCollection<MediaItemType>("media");
    const mItem = coll?.findOne({ _id: id });

    if (mItem) {
      coll.update({ ...mItem, localLocation: found ?? undefined });
      db.saveDatabase();
    }
  }

  return found ? localUri(found) : null;
};
