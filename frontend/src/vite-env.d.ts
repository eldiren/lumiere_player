/// <reference types="svelte" />
/// <reference types="vite/client" />

import { Media } from "./interfaces/media";

export {};

declare global {
  interface Window {
    api: {
      onOpenFile: (callback: (data: Media) => void) => Media;
      onLocalMediaDir: (callback: (data: string) => void) => string;
      onPreferences: (callback: () => void) => void;
      sendLocalMediaPick: () => void;
    };
  }
}
