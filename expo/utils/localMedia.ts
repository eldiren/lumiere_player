import { Directory, File, Paths } from "expo-file-system";

// Downloaded media mirrors the server's path layout under this subfolder of the app's
// Documents directory. Two reasons:
//   1. With `UIFileSharingEnabled` / `LSSupportsOpeningDocumentsInPlace` set, this
//      folder is browsable in the Files app, so users can back up or manually add files.
//   2. Only a RELATIVE path (below) is ever persisted in Loki. iOS rotates the app's
//      data-container UUID on reinstall/update/restore, so any stored ABSOLUTE
//      `file://.../<UUID>/Documents/...` URI goes stale and playback silently fails.
//      Rebuilding from the current `Paths.document` avoids that entirely.
export const MEDIA_DIR = "media";

// The API serves files as `${STORAGE_URL}/media/<relative-path>` (see
// api/src/lib/server/util/media.ts `addLocation`). Everything after the first `/media/`
// is the server-relative path we mirror locally.
export const serverRelPath = (remoteUrl: string): string | null => {
  if (!remoteUrl) return null;
  const marker = "/media/";
  const idx = remoteUrl.indexOf(marker);
  if (idx === -1) return null;
  const raw = remoteUrl.slice(idx + marker.length).split(/[?#]/)[0];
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
