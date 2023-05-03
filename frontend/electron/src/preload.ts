require("./rt/electron-rt");
//////////////////////////////
// User Defined Preload scripts below
import { contextBridge, ipcRenderer } from "electron";

const API = {
  onOpenFile: (callback) =>
    ipcRenderer.on("onOpenFile", (_event, args) => {
      callback(args);
    }),
  onPreferences: (callback) =>
    ipcRenderer.on("onPreferences", (_event, args) => {
      callback(args);
    }),
  onLocalMediaDir: (callback) =>
    ipcRenderer.on("onLocalMediaDir", (_event, args) => {
      callback(args);
    }),
  sendLocalMediaPick: () => ipcRenderer.send("sendLocalMediaPick"),
};

contextBridge.exposeInMainWorld("api", API);
