/// <reference types="vite/client" />

import type { Media, MediaAddType, MediaInput } from "./interfaces/media";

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
        callback: (data: { mediaDir: string; apiUrl: string; storageUrl: string }) => void
      ) => void;
      onSyncMedia: (
        callback: (data: { processPath: string; addType: MediaAddType; files: string[] }) => void
      ) => void;
      onYoutubeEntry: (callback: (processPath: string) => void) => void;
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
      invokeYoutubeFetch: (data: {
        processPath: string;
        yID: string;
        isPlaylist: boolean;
        downloadMedia?: MediaInput[];
      }) => Promise<MediaInput[]>;
      invokeSaveTestRun: (data: Media[]) => Promise<void>;
      onAddMediaProgress: (callback: (data: { progress: number; file: string }) => void) => void;
      onYoutubeProgress: (callback: (data: { vID: string; progress: number }) => void) => void;
    };
  }
}
