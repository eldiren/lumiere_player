require("./rt/electron-rt");
//////////////////////////////
// User Defined Preload scripts below
import { contextBridge, ipcRenderer } from "electron";
import { Media, MediaAddType, MediaInput } from "./interfaces/media";

export const API = {
  onOpenFile: (callback: (data: Media) => void) =>
    ipcRenderer.on("onOpenFile", (_event, args) => {
      callback(args);
    }),
  onPreferences: (callback: (data: { mediaDir: string; apiUrl: string }) => void) =>
    ipcRenderer.on("onPreferences", (_event, args) => {
      callback(args);
    }),
  onSyncMedia: (
    callback: (data: {
      processPath: string;
      addType: MediaAddType;
      files: string[];
    }) => void
  ) =>
    ipcRenderer.on("onSyncMedia", (_event, args) => {
      callback(args);
    }),
  onYoutubeEntry: (callback: (processPath: string) => void) =>
    ipcRenderer.on("onYoutubeEntry", (_event, args) => {
      callback(args);
    }),
  invokeLocalMediaPick: () => ipcRenderer.invoke("invokeLocalMediaPick"),
  invokeSaveApiUrl: (data: string) => ipcRenderer.invoke("invokeSaveApiUrl", data),
  invokeAddMedia: (data: {
    processPath: string;
    addType: MediaAddType;
    files: string[];
    raw: boolean;
    artist?: string;
    year?: number;
  }) => ipcRenderer.invoke("invokeAddMedia", data),
  invokeYoutubeFetch: (data: {
    processPath: string;
    yID: string;
    isPlaylist: boolean;
    downloadMedia?: MediaInput[];
  }) => ipcRenderer.invoke("invokeYoutubeFetch", data),
  onAddMediaProgress: (
    callback: (data: { progress: number; file: string }) => void
  ) =>
    ipcRenderer.on("onAddMediaProgress", (_event, args) => {
      callback(args);
    }),
  onYoutubeProgress: (
    callback: (data: { vID: string; progress: number }) => void
  ) => ipcRenderer.on("onYoutubeProgress", (_event, args) => callback(args)),
};

contextBridge.exposeInMainWorld("api", API);
