import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("api", {
  onOpenFile: (callback) =>
    ipcRenderer.on("onOpenFile", (_event, args) => {
      callback(args);
    }),
  onPreferences: (callback) =>
    ipcRenderer.on("onPreferences", (_event, args) => {
      callback(args);
    }),
  onSyncMedia: (callback) =>
    ipcRenderer.on("onSyncMedia", (_event, args) => {
      callback(args);
    }),
  onYoutubeEntry: (callback) =>
    ipcRenderer.on("onYoutubeEntry", (_event, args) => {
      callback(args);
    }),
  onScreenshot: (callback) => ipcRenderer.on("onScreenshot", (_event) => callback()),
  invokeSaveScreenshot: (data) => ipcRenderer.invoke("invokeSaveScreenshot", data),
  invokeLocalMediaPick: () => ipcRenderer.invoke("invokeLocalMediaPick"),
  invokeSaveApiUrl: (data) => ipcRenderer.invoke("invokeSaveApiUrl", data),
  invokeSaveStorageUrl: (data) => ipcRenderer.invoke("invokeSaveStorageUrl", data),
  invokeSaveListenBrainzToken: (data) => ipcRenderer.invoke("invokeSaveListenBrainzToken", data),
  invokeAddMedia: (data) => ipcRenderer.invoke("invokeAddMedia", data),
  invokeYtDlpStatus: () => ipcRenderer.invoke("invokeYtDlpStatus"),
  invokeYtDlpUpdate: () => ipcRenderer.invoke("invokeYtDlpUpdate"),
  invokeYtDlpCheck: () => ipcRenderer.invoke("invokeYtDlpCheck"),
  invokeFfmpegInstall: () => ipcRenderer.invoke("invokeFfmpegInstall"),
  invokeReadClipboard: () => ipcRenderer.invoke("invokeReadClipboard"),
  invokeYoutubePickFolder: (data) => ipcRenderer.invoke("invokeYoutubePickFolder", data),
  invokeYoutubeProbe: (data) => ipcRenderer.invoke("invokeYoutubeProbe", data),
  invokeYoutubeDownload: (data) => ipcRenderer.invoke("invokeYoutubeDownload", data),
  invokeYoutubeCancel: (data) => ipcRenderer.invoke("invokeYoutubeCancel", data),
  onYtDlpStatus: (callback) => ipcRenderer.on("onYtDlpStatus", (_event, args) => callback(args)),
  invokeDownloadMedia: (data) => ipcRenderer.invoke("invokeDownloadMedia", data),
  invokeClearDownload: (data) => ipcRenderer.invoke("invokeClearDownload", data),
  invokeResolveDownload: (data) => ipcRenderer.invoke("invokeResolveDownload", data),
  invokeSaveTestRun: (data) => ipcRenderer.invoke("invokeSaveTestRun", data),
  onAddMediaProgress: (callback) =>
    ipcRenderer.on("onAddMediaProgress", (_event, args) => {
      callback(args);
    }),
  onYoutubeProgress: (callback) =>
    ipcRenderer.on("onYoutubeProgress", (_event, args) => callback(args)),
  onDownloadProgress: (callback) =>
    ipcRenderer.on("onDownloadProgress", (_event, args) => callback(args)),
  onRemoteCommand: (callback) =>
    ipcRenderer.on("onRemoteCommand", (_event, args) => callback(args)),
  sendRemoteStatus: (data) => ipcRenderer.send("remoteStatus", data)
} satisfies Window["api"]);
