/// <reference types="svelte" />
/// <reference types="vite/client" />

import { Media } from "./interfaces/media";

export {};

declare global {
  interface Window {
    api: {
      onOpenFile: (callback: (data: Media) => void) => Media;
    };
  }
}
