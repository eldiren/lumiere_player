/// <reference types="vite/client" />

import type { Media, MediaAddType, MediaInput } from "./interfaces/media";
import type { YtDlpStatus, YtDownloadJob, YtProbeResult, YtProgress } from "./interfaces/youtube";

export type RemoteCommand =
  | { type: "playMedia"; mediaID: string }
  | { type: "playPause" }
  | { type: "next" }
  | { type: "prev" }
  | { type: "seek"; time: number }
  | { type: "setVolume"; value: number }
  | { type: "getStatus" };

export type RemoteStatus = {
  type: "status";
  media: { _id: string; name: string; artist: string; album: string; artwork: string } | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
};

interface ImportMetaEnv {
  // more env variables...
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare global {
  interface Window {
    api: {
      onOpenFile: (callback: (data: Media) => void) => void;
      onPreferences: (
        callback: (data: {
          mediaDir: string;
          apiUrl: string;
          storageUrl: string;
          listenBrainzToken?: string;
          remoteAddress?: string;
        }) => void
      ) => void;
      onSyncMedia: (
        callback: (data: { processPath: string; addType: MediaAddType; files: string[] }) => void
      ) => void;
      onYoutubeEntry: (callback: (data: { mediaDir: string }) => void) => void;
      onScreenshot: (callback: () => void) => void;
      invokeSaveScreenshot: (data: string) => Promise<void>;
      invokeLocalMediaPick: () => Promise<string>;
      invokeSaveApiUrl: (data: string) => void;
      invokeSaveStorageUrl: (data: string) => void;
      invokeSaveListenBrainzToken: (data: string) => void;
      invokeAddMedia: (data: {
        processPath: string;
        addType: MediaAddType;
        files: string[];
        raw: boolean;
        artist?: string;
        year?: number;
      }) => Promise<MediaInput[]>;
      invokeYtDlpStatus: () => Promise<YtDlpStatus>;
      invokeYtDlpUpdate: () => Promise<YtDlpStatus>;
      invokeYtDlpCheck: () => Promise<YtDlpStatus>;
      invokeFfmpegInstall: () => Promise<YtDlpStatus>;
      invokeReadClipboard: () => Promise<string>;
      invokeYoutubePickFolder: (data: { defaultPath: string }) => Promise<string>;
      invokeYoutubeProbe: (data: { url: string; noPlaylist: boolean }) => Promise<YtProbeResult>;
      invokeYoutubeDownload: (data: YtDownloadJob) => Promise<MediaInput>;
      invokeYoutubeCancel: (data: { jobID: string }) => Promise<void>;
      onYtDlpStatus: (callback: (status: YtDlpStatus) => void) => void;
      invokeDownloadMedia: (data: { id: string; url: string; location: string }) => Promise<string>;
      invokeClearDownload: (data: { location: string }) => Promise<boolean>;
      invokeResolveDownload: (data: { location: string; stored?: string }) => Promise<string>;
      invokeSaveTestRun: (data: Media[]) => Promise<void>;
      onAddMediaProgress: (callback: (data: { progress: number; file: string }) => void) => void;
      onYoutubeProgress: (callback: (data: YtProgress) => void) => void;
      onDownloadProgress: (
        callback: (data: { id: string; loaded: number; total: number }) => void
      ) => void;
      onRemoteCommand: (callback: (command: RemoteCommand) => void) => void;
      sendRemoteStatus: (data: RemoteStatus) => void;
    };
  }
}
