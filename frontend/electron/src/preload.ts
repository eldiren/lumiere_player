require("./rt/electron-rt");
//////////////////////////////
// User Defined Preload scripts below
import { contextBridge, ipcRenderer } from "electron";
import { Media, MediaAddType } from "./interfaces/media";

export const API = {
  onOpenFile: (callback: (data: Media) => void) =>
    ipcRenderer.on("onOpenFile", (_event, args) => {
      callback(args);
    }),
  onPreferences: (callback: (data: string) => void) =>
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
  invokeLocalMediaPick: () => ipcRenderer.invoke("sendLocalMediaPick"),
  invokeAddMedia: (data: {
    processPath: string;
    addType: MediaAddType;
    files: string[];
    raw: boolean;
    artist?: string;
    year?: number;
  }) => ipcRenderer.invoke("invokeAddMedia", data),
  onAddMediaProgress: (
    callback: (data: { progress: number; file: string }) => void
  ) =>
    ipcRenderer.on("onAddMediaProgress", (_event, args) => {
      callback(args);
    }),
};

contextBridge.exposeInMainWorld("api", API);
