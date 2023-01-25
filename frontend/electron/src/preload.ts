require("./rt/electron-rt");
//////////////////////////////
// User Defined Preload scripts below
import { contextBridge, ipcRenderer } from "electron";

const API = {
  onOpenFile: (callback) =>
    ipcRenderer.on("open-file", (_event, args) => {
      callback(args);
    }),
};

contextBridge.exposeInMainWorld("api", API);
