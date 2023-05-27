/// <reference types="svelte" />
/// <reference types="vite/client" />

import { Media, MediaAddType, type MediaInput } from "./interfaces/media";
import { API } from "../electron/src/preload";

export {};

declare global {
  interface Window {
    api: typeof API;
    onYouTubeIframeAPIReady: () => void;
  }
}
