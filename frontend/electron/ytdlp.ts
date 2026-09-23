import { app } from "electron";
import path from "path";
import fs from "fs";
import { spawn, ChildProcess } from "child_process";
import zlib from "zlib";
import axios from "axios";
import * as mime from "mime-types";
import { parseFile } from "music-metadata";
import { MediaInput, MediaType } from "./interfaces/types.js";

// yt-dlp is not bundled with the app: it is fetched from GitHub on first launch into the
// user data folder, where it can be replaced in place when a new release comes out.
// YouTube breaks old versions often, so staying current matters more than pinning.

const RELEASES_API = "https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest";
const RELEASE_DOWNLOAD = "https://github.com/yt-dlp/yt-dlp/releases/latest/download";

// ffmpeg (plus ffprobe) is only fetched when the system doesn't already have it. These are
// static, gzipped builds; the release is pinned since merging and converting don't need
// the newest ffmpeg, and a moving "latest" could change asset names under us.
const FFMPEG_DOWNLOAD = "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1";

export type YtDlpStatus = {
  state: "missing" | "installing" | "ready" | "error";
  version: string;
  latest: string;
  updateAvailable: boolean;
  progress: number;
  error: string;
  // ffmpeg is usable (found on the system or downloaded).
  ffmpeg: boolean;
  ffmpegState: "missing" | "installing" | "ready" | "error";
  ffmpegSource: "system" | "managed" | "";
  ffmpegProgress: number;
  ffmpegError: string;
};

export type YtFormatOptions = {
  mode: "video" | "audio";
  container: string;
  quality: string;
  videoCodec: string;
  audioCodec: string;
};

export type YtProbeEntry = {
  id: string;
  url: string;
  title: string;
  uploader: string;
  duration: number;
  thumbnail: string;
};

export type YtProbeResult = {
  type: "video" | "playlist";
  url: string;
  id: string;
  title: string;
  uploader: string;
  duration: number;
  viewCount: number;
  thumbnail: string;
  entries: YtProbeEntry[];
};

export type YtDownloadJob = {
  jobID: string;
  url: string;
  folder: string;
  fileName: string;
  options: YtFormatOptions;
  playlist?: { id: string; title: string; index: number; count: number };
};

let status: YtDlpStatus = {
  state: "missing",
  version: "",
  latest: "",
  updateAvailable: false,
  progress: 0,
  error: "",
  ffmpeg: false,
  ffmpegState: "missing",
  ffmpegSource: "",
  ffmpegProgress: 0,
  ffmpegError: ""
};

let statusListener: (s: YtDlpStatus) => void = () => {};
let installing: Promise<YtDlpStatus> | null = null;
let installingFfmpeg: Promise<YtDlpStatus> | null = null;
const jobs = new Map<string, ChildProcess>();

const setStatus = (patch: Partial<YtDlpStatus>) => {
  status = { ...status, ...patch };
  statusListener(status);
};

export const onYtDlpStatus = (listener: (s: YtDlpStatus) => void) => {
  statusListener = listener;
};

export const getYtDlpStatus = () => status;

const exeName = (name: string) => (process.platform === "win32" ? `${name}.exe` : name);

const binDir = () => path.join(app.getPath("userData"), "bin");

const binPath = () => path.join(binDir(), exeName("yt-dlp"));

const releaseAsset = () => {
  if (process.platform === "darwin") return "yt-dlp_macos";
  if (process.platform === "win32")
    return process.arch === "arm64" ? "yt-dlp_arm64.exe" : "yt-dlp.exe";
  return process.arch === "arm64" ? "yt-dlp_linux_aarch64" : "yt-dlp_linux";
};

// ffmpeg is needed to merge separate video/audio streams and to convert audio; without it
// only single-file formats work. An ffmpeg already on the system is used as is. Apps
// launched from the Finder/desktop don't inherit the shell PATH, so the usual
// package-manager locations are searched as well.
const findSystemFfmpeg = (): string | null => {
  const dirs = [
    ...(process.env.PATH ?? "").split(path.delimiter),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/usr/bin",
    "/opt/local/bin",
    "/snap/bin"
  ];

  for (const dir of dirs) {
    if (dir && dir !== binDir() && fs.existsSync(path.join(dir, exeName("ffmpeg")))) return dir;
  }

  return null;
};

// The directory handed to yt-dlp's --ffmpeg-location; it finds ffprobe alongside.
let ffmpegDir: string | null = null;

const ffmpegPlatform = () => {
  const arch = process.platform === "win32" ? "x64" : process.arch;
  return `${process.platform}-${arch}`;
};

// YouTube requires a JavaScript runtime to solve its player challenges. Electron is one:
// with ELECTRON_RUN_AS_NODE set, the app binary behaves exactly like `node`, so nothing
// extra has to be installed on the user's machine.
const baseArgs = () => {
  const args = ["--no-update", "--js-runtimes", `node:${process.execPath}`];
  if (ffmpegDir) args.push("--ffmpeg-location", ffmpegDir);
  return args;
};

const runYtDlp = (args: string[], onLine?: (line: string) => void) => {
  const child = spawn(binPath(), [...baseArgs(), ...args], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }
  });

  const result = new Promise<{ stdout: string; errors: string[] }>((resolve, reject) => {
    let stdout = "";
    let pending = "";
    const errors: string[] = [];

    child.stdout?.on("data", (data: Buffer) => {
      const text = data.toString();
      stdout += text;

      if (onLine) {
        pending += text;
        const lines = pending.split(/\r?\n/);
        pending = lines.pop() ?? "";
        lines.forEach(onLine);
      }
    });

    child.stderr?.on("data", (data: Buffer) => {
      for (const line of data.toString().split(/\r?\n/)) {
        if (line.startsWith("ERROR:")) errors.push(line.replace(/^ERROR:\s*/, ""));
      }
    });

    child.on("error", reject);

    child.on("close", (code, signal) => {
      if (pending && onLine) onLine(pending);
      if (code === 0) resolve({ stdout, errors });
      else if (signal) reject(new Error("Cancelled"));
      else reject(new Error(errors[errors.length - 1] || `yt-dlp exited with code ${code}`));
    });
  });

  return { child, result };
};

const readVersion = async () => {
  const { result } = runYtDlp(["--version"]);
  return (await result).stdout.trim();
};

// Download a binary next to the old one and swap it in, so a failed or interrupted
// download never leaves the app without a working copy. Progress is reported in whole
// percents; per-chunk IPC traffic would swamp the renderer.
const downloadBinary = async (
  url: string,
  target: string,
  gzipped: boolean,
  onProgress: (progress: number) => void
) => {
  const temp = `${target}.download`;

  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });

    const res = await axios({ url, method: "GET", responseType: "stream" });

    const total = Number(res.headers["content-length"]) || 0;
    let loaded = 0;
    let reported = 0;

    res.data.on("data", (chunk: Buffer) => {
      loaded += chunk.length;
      if (total && loaded / total - reported >= 0.01) {
        reported = loaded / total;
        onProgress(reported);
      }
    });

    const writer = fs.createWriteStream(temp, { mode: 0o755 });
    const source = gzipped ? res.data.pipe(zlib.createGunzip()) : res.data;
    source.pipe(writer);

    await new Promise<void>((resolve, reject) => {
      writer.on("finish", resolve);
      writer.on("error", reject);
      res.data.on("error", reject);
      source.on("error", reject);
    });

    fs.chmodSync(temp, 0o755);
    fs.renameSync(temp, target);
  } catch (err) {
    fs.rmSync(temp, { force: true });
    throw err;
  }
};

const install = async (): Promise<YtDlpStatus> => {
  const target = binPath();

  setStatus({ state: "installing", progress: 0, error: "" });

  try {
    await downloadBinary(`${RELEASE_DOWNLOAD}/${releaseAsset()}`, target, false, (progress) =>
      setStatus({ progress })
    );

    const version = await readVersion();
    setStatus({
      state: "ready",
      version,
      progress: 1,
      updateAvailable: !!status.latest && status.latest > version
    });
  } catch (err) {
    setStatus({
      state: fs.existsSync(target) ? "ready" : "error",
      error: `Could not download yt-dlp: ${(err as Error).message}`
    });
  }

  return status;
};

const runsOk = (exe: string) =>
  new Promise<boolean>((resolve) => {
    const child = spawn(exe, ["-version"], { stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });

// ffmpeg and ffprobe are fetched together; ffmpeg is roughly nine tenths of the bytes.
const installFfmpegBinaries = async (): Promise<YtDlpStatus> => {
  setStatus({ ffmpegState: "installing", ffmpegProgress: 0, ffmpegError: "" });

  try {
    const platform = ffmpegPlatform();

    await downloadBinary(
      `${FFMPEG_DOWNLOAD}/ffmpeg-${platform}.gz`,
      path.join(binDir(), exeName("ffmpeg")),
      true,
      (p) => setStatus({ ffmpegProgress: p * 0.9 })
    );
    await downloadBinary(
      `${FFMPEG_DOWNLOAD}/ffprobe-${platform}.gz`,
      path.join(binDir(), exeName("ffprobe")),
      true,
      (p) => setStatus({ ffmpegProgress: 0.9 + p * 0.1 })
    );

    if (!(await runsOk(path.join(binDir(), exeName("ffmpeg")))))
      throw new Error("the downloaded ffmpeg does not run on this system");

    ffmpegDir = binDir();
    setStatus({
      ffmpeg: true,
      ffmpegState: "ready",
      ffmpegSource: "managed",
      ffmpegProgress: 1
    });
  } catch (err) {
    setStatus({
      ffmpegState: status.ffmpeg ? "ready" : "error",
      ffmpegError: `Could not download ffmpeg: ${(err as Error).message}`
    });
  }

  return status;
};

export const installFfmpeg = () => {
  if (!installingFfmpeg)
    installingFfmpeg = installFfmpegBinaries().finally(() => (installingFfmpeg = null));
  return installingFfmpeg;
};

// Prefer an ffmpeg the user already has (usually newer), then our own copy, and only
// download when there is neither.
const ensureFfmpeg = async () => {
  const systemDir = findSystemFfmpeg();

  if (systemDir) {
    ffmpegDir = systemDir;
    setStatus({ ffmpeg: true, ffmpegState: "ready", ffmpegSource: "system" });
    return;
  }

  if (await runsOk(path.join(binDir(), exeName("ffmpeg")))) {
    ffmpegDir = binDir();
    setStatus({ ffmpeg: true, ffmpegState: "ready", ffmpegSource: "managed" });
    return;
  }

  await installFfmpeg();
};

export const installYtDlp = () => {
  if (!installing) installing = install().finally(() => (installing = null));
  return installing;
};

export const checkYtDlpUpdate = async (): Promise<YtDlpStatus> => {
  try {
    const res = await axios.get(RELEASES_API, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "lumiere-player" }
    });
    const latest = String(res.data.tag_name ?? "");

    // Release tags are zero-padded dates (2026.08.19, 2026.08.19.1), so they sort as strings.
    setStatus({ latest, updateAvailable: !!status.version && latest > status.version });
  } catch (err) {
    console.error("yt-dlp update check failed:", err);
  }

  return status;
};

// Called once at startup: fetch the binary if it isn't there yet, then look for updates.
export const ensureYtDlp = async () => {
  // ffmpeg downloads alongside yt-dlp rather than after it.
  const ffmpegReady = ensureFfmpeg();

  if (!fs.existsSync(binPath())) {
    setStatus({ state: "missing" });
    await installYtDlp();
  } else {
    try {
      setStatus({ state: "ready", version: await readVersion(), error: "" });
    } catch (err) {
      // A corrupt binary (interrupted copy, wrong arch) is replaced rather than reported.
      await installYtDlp();
    }
  }

  await checkYtDlpUpdate();
  await ffmpegReady;
  return status;
};

const bestThumbnail = (info: any): string => {
  if (info.thumbnail) return info.thumbnail;
  const thumbs: { url: string; width?: number }[] = info.thumbnails ?? [];
  return thumbs.length ? thumbs[thumbs.length - 1].url : "";
};

const toEntry = (e: any): YtProbeEntry => ({
  id: String(e.id ?? ""),
  url: e.url || e.webpage_url || e.original_url || "",
  title: e.title || e.id || "Untitled",
  uploader: e.uploader || e.channel || "",
  duration: Number(e.duration) || 0,
  thumbnail: bestThumbnail(e)
});

export const probeUrl = async (url: string, noPlaylist: boolean): Promise<YtProbeResult> => {
  if (status.state !== "ready") throw new Error("yt-dlp is not installed yet");

  const args = ["-J", "--flat-playlist"];
  if (noPlaylist) args.push("--no-playlist");
  args.push("--", url);

  const { result } = runYtDlp(args);
  const info = JSON.parse((await result).stdout);

  const isPlaylist = info._type === "playlist" || Array.isArray(info.entries);

  return {
    type: isPlaylist ? "playlist" : "video",
    url: info.webpage_url || url,
    id: String(info.id ?? ""),
    title: info.title || "Untitled",
    uploader: info.uploader || info.channel || "",
    duration: Number(info.duration) || 0,
    viewCount: Number(info.view_count) || 0,
    thumbnail: bestThumbnail(info),
    entries: isPlaylist
      ? (info.entries ?? [])
          .filter(Boolean)
          .map(toEntry)
          .filter((e: YtProbeEntry) => e.url)
      : []
  };
};

// yt-dlp format selector for the chosen options. H.264/AAC are what YouTube calls
// avc1/mp4a; the fallbacks keep a download working when the exact combination isn't
// offered instead of failing outright.
const VCODEC: Record<string, string> = {
  h264: "[vcodec^=avc1]",
  h265: "[vcodec~='^(hevc|hvc1|hev1)']",
  vp9: "[vcodec~='^(vp9|vp09)']",
  av1: "[vcodec^=av01]"
};
const ACODEC: Record<string, string> = {
  aac: "[acodec^=mp4a]",
  opus: "[acodec=opus]"
};

const formatArgs = (o: YtFormatOptions, hasFfmpeg: boolean): string[] => {
  if (o.mode === "audio") {
    if (!hasFfmpeg) return ["-f", "ba[ext=m4a]/ba/b"];

    const pref =
      o.container === "m4a"
        ? "ba[ext=m4a]/ba/b"
        : o.container === "opus"
          ? "ba[acodec=opus]/ba/b"
          : "ba/b";
    const args = ["-f", pref, "-x", "--audio-format", o.container];
    if (o.quality !== "best" && ["mp3", "m4a", "opus"].includes(o.container))
      args.push("--audio-quality", `${o.quality}K`);
    else args.push("--audio-quality", "0");
    return args;
  }

  const h = o.quality === "best" ? "" : `[height<=${o.quality}]`;

  // Without ffmpeg separate streams can't be merged, so only pre-muxed files qualify.
  if (!hasFfmpeg) return ["-f", `b${h}[ext=${o.container}]/b${h}/b`];

  const vc = VCODEC[o.videoCodec] ?? "";
  const ac = ACODEC[o.audioCodec] ?? "";
  const selector = [`bv${h}${vc}+ba${ac}`, `bv${h}${vc}+ba`, `bv${h}+ba`, `b${h}`, "b"].join("/");

  return ["-f", selector, "--merge-output-format", o.container];
};

// Mirrors safePathSegment in the API: stored locations become URLs, so characters with
// meaning in a URL or a filesystem are dropped. `%` would also be read by yt-dlp as the
// start of an output template field.
export const safePathSegment = (value: unknown) =>
  String(value ?? "")
    .replace(/\s*[/\\:]+\s*/g, "-")
    .replace(/[?#%*"<>|\u0000-\u001f]+/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "")
    .slice(0, 150)
    .trim();

const saveThumbnail = async (url: string, localRoot: string, name: string) => {
  if (!url) return "";

  try {
    let ext = path.extname(new URL(url).pathname).toLowerCase();
    if (![".jpg", ".jpeg", ".png", ".webp"].includes(ext)) ext = ".jpg";

    const artLocation = `/artwork/${name}${ext}`;
    const target = path.join(localRoot, "artwork", `${name}${ext}`);

    const res = await axios({ url, method: "GET", responseType: "arraybuffer" });
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, Buffer.from(res.data));

    return artLocation;
  } catch (err) {
    console.error("Thumbnail download failed:", err);
    return "";
  }
};

const cleanupPartial = (folder: string, fileName: string) => {
  try {
    for (const f of fs.readdirSync(folder)) {
      if (f.startsWith(`${fileName}.`) && /\.(part|ytdl|temp)(-Frag\d+)?$|\.f\d+\./.test(f))
        fs.rmSync(path.join(folder, f), { force: true });
    }
  } catch {
    // Nothing to tidy.
  }
};

export const cancelDownload = (jobID: string) => {
  jobs.get(jobID)?.kill();
};

export const downloadMedia = async (
  job: YtDownloadJob,
  localRoot: string,
  onProgress: (data: { id: string; progress: number; status: string }) => void
): Promise<MediaInput> => {
  if (status.state !== "ready") throw new Error("yt-dlp is not installed yet");

  const rootPath = path.resolve(localRoot);
  const folder = path.resolve(job.folder);

  // Stored locations are relative to the local media directory, so anything outside it
  // could never be found again by the other clients.
  if (folder !== rootPath && !folder.startsWith(rootPath + path.sep))
    throw new Error("The save folder must be inside the Local Media Directory");

  fs.mkdirSync(folder, { recursive: true });

  const fileName = safePathSegment(job.fileName) || "download";
  const output = path.join(folder, fileName).replace(/%/g, "%%") + ".%(ext)s";

  const args = [
    "--newline",
    "--progress",
    "--quiet",
    "--no-mtime",
    "--no-playlist",
    "--progress-template",
    "download:LPPROG%(progress)j",
    "--print",
    "after_move:LPINFO%()j",
    ...formatArgs(job.options, status.ffmpeg),
    "-o",
    output,
    "--",
    job.url
  ];

  let info: any = null;

  const { child, result } = runYtDlp(args, (line) => {
    if (line.startsWith("LPPROG")) {
      try {
        const p = JSON.parse(line.slice(6));
        const total = p.total_bytes || p.total_bytes_estimate || 0;

        // Separate video and audio streams download one after the other, so progress
        // restarts at 0 for the second stream.
        onProgress({
          id: job.jobID,
          progress: total ? p.downloaded_bytes / total : 0,
          status: p.status === "finished" ? "processing" : "downloading"
        });
      } catch {
        // Partial line; the next one will do.
      }
    } else if (line.startsWith("LPINFO")) {
      info = JSON.parse(line.slice(6));
    }
  });

  jobs.set(job.jobID, child);

  try {
    await result;
  } catch (err) {
    cleanupPartial(folder, fileName);
    throw err;
  } finally {
    jobs.delete(job.jobID);
  }

  const filePath: string = info?.filepath || info?._filename;
  if (!filePath || !fs.existsSync(filePath))
    throw new Error("Download finished but no file was produced");

  onProgress({ id: job.jobID, progress: 1, status: "processing" });

  const location = "/" + path.relative(rootPath, filePath).split(path.sep).join(path.posix.sep);
  const ext = path.extname(filePath).toLowerCase();
  const isAudio = job.options.mode === "audio";

  const artwork = await saveThumbnail(
    bestThumbnail(info),
    rootPath,
    safePathSegment(`${info.title || fileName} [${info.id}]`)
  );

  const metadata: { name: string; value: any }[] = [];

  if (info.duration) metadata.push({ name: "totalTime", value: Math.floor(info.duration * 1000) });

  try {
    const parsed = await parseFile(filePath);
    if (parsed.format.bitrate)
      metadata.push({ name: "bitrate", value: Math.floor(parsed.format.bitrate / 1000) });
    if (parsed.format.sampleRate)
      metadata.push({ name: "sampleRate", value: parsed.format.sampleRate });
    if (!info.duration && parsed.format.duration)
      metadata.push({ name: "totalTime", value: Math.floor(parsed.format.duration * 1000) });
  } catch {
    // Not every container is readable by music-metadata; yt-dlp's info is enough.
  }

  const artist = info.artist || info.uploader || info.channel;
  if (artist) metadata.push({ name: "artist", value: artist });
  if (info.upload_date)
    metadata.push({ name: "year", value: parseInt(String(info.upload_date).slice(0, 4)) });
  if (info.extractor_key === "Youtube") metadata.push({ name: "youtubeID", value: info.id });

  if (job.playlist) {
    metadata.push({ name: "album", value: job.playlist.title });
    metadata.push({ name: "mediaNumber", value: job.playlist.index });
    metadata.push({ name: "mediaCount", value: job.playlist.count });
    // The server copies this onto the album it creates for the playlist, as its youtubeID.
    if (info.extractor_key === "Youtube" && job.playlist.id)
      metadata.push({ name: "youtubePlaylistID", value: job.playlist.id });
  }

  metadata.push({ name: "mediatype", value: mime.lookup(filePath) || "" });
  metadata.push({ name: "size", value: fs.statSync(filePath).size });
  metadata.push({ name: "location", value: location });
  metadata.push({
    name: "kind",
    value: (() => {
      if (ext === ".mp4") return "MPEG-4 video file";
      if (ext === ".mp3") return "MPEG audio file";
      if (ext === ".m4a") return "MPEG-4 audio file";
      return "";
    })()
  });

  return {
    name: info.title || fileName,
    mediaType: isAudio ? MediaType.AudioTrack : MediaType.VideoTrack,
    dateAdded: new Date(),
    dateModified: new Date(),
    rating: 0,
    description: info.description || "",
    bookmarks: (info.chapters ?? []).map((c: { title: string; start_time: number }) => ({
      note: c.title,
      time: c.start_time
    })),
    artwork: artwork ? [artwork] : [],
    tags: info.tags ?? [],
    metadata
  };
};
