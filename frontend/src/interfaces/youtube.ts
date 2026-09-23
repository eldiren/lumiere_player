// Mirrors the types in electron/ytdlp.ts; keep the two in sync.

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

export type YtProgress = { id: string; progress: number; status: string };
