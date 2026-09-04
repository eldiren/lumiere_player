import { app, BrowserWindow, protocol, ipcMain, dialog, Menu, MenuItem } from "electron";
import path from "path";
import fs from "fs";
import Store from "electron-store";
import { Media, MediaAddType, MediaInput, MediaType } from "./interfaces/types.js";
import sanitize from "sanitize-filename";
import * as mime from "mime-types";
import { IAudioMetadata, parseFile } from "music-metadata";
import { randomUUID } from "crypto";
import axios from "axios";
import Bonjour from "bonjour-service";
import os from "node:os";
import { WebSocketServer, WebSocket } from "ws";

import {
  isDev,
  upsertKeyValue,
  isMac,
  encodeFromFile,
  ytGetInfo,
  ytDownload,
  getFileExtension,
  LOCAL_FILE_SCHEME,
  toLocalFileUrl,
  localFileUrlToPath
} from "./utils.js";

const storage = new Store();
const bonjour = new Bonjour();

// The <video> element carries crossorigin="anonymous" (needed so remote
// subtitle tracks load), which makes every source it loads a CORS request.
// Chromium only allows those on schemes it knows are CORS-capable, so a plain
// custom scheme is rejected outright with "Cross origin requests are only
// supported for protocol schemes: ... http, https" and local files never play.
// Declaring the scheme privileged fixes that; it MUST happen before app ready.
// `stream` keeps Range requests working so seeking in local media still works.
protocol.registerSchemesAsPrivileged([
  {
    scheme: LOCAL_FILE_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
]);

// On Linux (especially under Wayland) Chromium often fails to detect the mouse
// and reports `(hover: none)` / `(pointer: coarse)`, which disables every
// Tailwind `hover:`/`group-hover:` utility — they compile behind a
// `@media (hover: hover)` query. Force fine-pointer + hover-capable so CSS
// hover works like it does on macOS/Windows. Must run before `app` is ready.
// (2 = hover-capable, 4 = fine pointer.)
if (process.platform === "linux") {
  app.commandLine.appendSwitch(
    "blink-settings",
    "primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4"
  );
  // Under Wayland's ozone backend pointer/hover events can still misbehave;
  // pin Chromium to the X11 backend (via XWayland) so hover fires reliably.
  if (process.env.WAYLAND_DISPLAY || process.env.XDG_SESSION_TYPE === "wayland") {
    app.commandLine.appendSwitch("ozone-platform", "x11");
  }
}

// Remote-play control server: mobile clients connect over the LAN and send
// playback commands; we forward them to the renderer and broadcast playback
// status back. The port matches the Bonjour advertisement below.
const REMOTE_PORT = 4555;
const remoteClients = new Set<WebSocket>();
let remoteServer: WebSocketServer | null = null;
let lastRemoteStatus: unknown = null;

const broadcastRemoteStatus = (status: unknown) => {
  const payload = JSON.stringify(status);
  for (const client of remoteClients) {
    if (client.readyState === WebSocket.OPEN) client.send(payload);
  }
};

app.on("ready", async () => {
  const mainWindow = new BrowserWindow({
    title: "Lumiere Player",
    width: 1000,
    height: 800,
    show: false,
    webPreferences: {
      preload: path.join(app.getAppPath(), isDev() ? "." : "..", "/build-electron/preload.cjs")
    }
  });

  if (isDev()) mainWindow.loadURL("http://localhost:3000");
  else mainWindow.loadFile(path.join(app.getAppPath(), "/build/index.html"));

  const splashWindow = new BrowserWindow({
    width: 400,
    height: 400,
    frame: false,
    transparent: true
  });

  let imageUrl = "";
  try {
    imageUrl = await encodeFromFile(path.join(app.getAppPath(), "/assets/appIcon.png"));
  } catch (err) {
    imageUrl = "";
  }

  const splashHtml = `<html style="width: 100%; height: 100%; margin: 0; overflow: hidden;"><body style="width: 100%; height: 100%;"><div style="background: center/cover url('${imageUrl}') no-repeat; margin: 0; overflow: hidden; height: 100%; z-index: 100;">${imageUrl ? "" : '<h1 style="color: #FFF;">Lumiere Player</h1>'}</div></body></html>`;

  splashWindow.loadURL(`data:text/html;charset=UTF-8,${encodeURIComponent(splashHtml)}`);

  splashWindow.webContents.on("dom-ready", async () => {
    splashWindow.show();
  });

  mainWindow.webContents.on("dom-ready", async () => {
    mainWindow.show();
    if (isDev()) mainWindow.webContents.openDevTools();
    splashWindow.close();

    bonjour.publish({
      name: `${os.hostname()} Lumiere Player`,
      type: "lumiereplayer",
      port: REMOTE_PORT
    });

    if (!remoteServer) {
      remoteServer = new WebSocketServer({ port: REMOTE_PORT });

      remoteServer.on("connection", (socket) => {
        remoteClients.add(socket);

        // Bring a freshly connected remote up to date, then ask the renderer
        // to re-emit so we capture anything that changed since the last push.
        if (lastRemoteStatus) socket.send(JSON.stringify(lastRemoteStatus));
        mainWindow.webContents.send("onRemoteCommand", { type: "getStatus" });

        socket.on("message", (raw) => {
          let command: unknown;
          try {
            command = JSON.parse(raw.toString());
          } catch {
            return;
          }
          mainWindow.webContents.send("onRemoteCommand", command);
        });

        socket.on("close", () => remoteClients.delete(socket));
        socket.on("error", () => remoteClients.delete(socket));
      });

      remoteServer.on("error", (err) => console.error("Remote server error:", err));

      // The renderer pushes playback status here; relay it to every remote.
      ipcMain.on("remoteStatus", (_event, status) => {
        lastRemoteStatus = status;
        broadcastRemoteStatus(status);
      });
    }
  });

  app.on("before-quit", () => {
    for (const client of remoteClients) client.close();
    remoteServer?.close();
  });

  // Right click and spellcheck
  mainWindow.webContents.session.setSpellCheckerLanguages(["en-US"]);

  mainWindow.webContents.on("context-menu", (_, params) => {
    const menu = new Menu();

    // Add each spelling suggestion
    for (const suggestion of params.dictionarySuggestions) {
      menu.append(
        new MenuItem({
          label: suggestion,
          click: () => mainWindow.webContents.replaceMisspelling(suggestion)
        })
      );
    }

    if (params.mediaType === "video") {
      menu.append(
        new MenuItem({
          label: "Screenshot",
          click: () => {
            mainWindow.webContents.send("onScreenshot");
          }
        })
      );
    }

    if (params.misspelledWord) {
      menu.append(
        new MenuItem({
          label: "Add to dictionary",
          click: () =>
            mainWindow.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord)
        })
      );
    }

    menu.popup();
  });

  protocol.registerFileProtocol(LOCAL_FILE_SCHEME, (request, callback) => {
    try {
      // The scheme is CORS-enabled, so the response has to actually grant
      // access — without the header the renderer (origin file:// in packaged
      // builds, http://localhost:3000 in dev) still fails the CORS check.
      return callback({
        path: localFileUrlToPath(request.url),
        headers: { "Access-Control-Allow-Origin": "*" }
      });
    } catch (error) {
      console.error(`Cannot serve ${request.url}:`, error);
      return callback({ error: -6 }); // net::ERR_FILE_NOT_FOUND
    }
  });

  // The Help > About menu uses role: "about", which on Linux/Windows shows a
  // native panel populated ONLY from these options (macOS reads them from the
  // app bundle instead). Without this call the panel shows just name + version.
  // The about-panel icon is loaded by Electron's native code, which can't read
  // out of app.asar — so in packaged builds it lives in app.asar.unpacked (see
  // asarUnpack in electron-builder.json). In dev there is no asar.
  const aboutIconPath = isDev()
    ? path.join(app.getAppPath(), "/assets/appIcon.png")
    : path.join(process.resourcesPath, "app.asar.unpacked/assets/appIcon.png");

  app.setAboutPanelOptions({
    applicationName: "Lumiere Player",
    applicationVersion: app.getVersion(),
    copyright: "Copyright © 2026 Logiciel Lumiere",
    iconPath: aboutIconPath,
    website: "https://player.example.com"
  });

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: isMac() ? "Lumiere Player" : "File",
        submenu: [
          {
            label: "Open",
            click: () => {
              dialog.showOpenDialog({ properties: ["openFile"] }).then((res) => {
                if (!res.canceled) {
                  const media = parseMediaFile(res.filePaths[0]);
                  mainWindow.webContents.send("onOpenFile", media);
                }
              });
            }
          },
          { type: "separator" },
          { label: "Open Recent..." },
          { type: "separator" },
          {
            label: "Preferences",
            click: () => {
              mainWindow.webContents.send("onPreferences", {
                mediaDir: getLocalRoot(),
                apiUrl: getApiUrl(),
                storageUrl: getStorageUrl(),
                listenBrainzToken: getListenBrainzToken(),
                remoteAddress: getRemoteAddress()
              });
            }
          },
          ...(isMac()
            ? ([
                { type: "separator" },
                { role: "services" },
                { type: "separator" },
                { role: "hide" },
                { role: "unhide" }
              ] as any)
            : []),
          { type: "separator" },
          { role: "quit" }
        ]
      },
      {
        label: "Edit",
        submenu: [
          { label: "Undo", accelerator: "CmdOrCtrl+Z", role: "undo" },
          { label: "Redo", accelerator: "Shift+CmdOrCtrl+Z", role: "redo" },
          { type: "separator" },
          { label: "Cut", accelerator: "CmdOrCtrl+X", role: "cut" },
          { label: "Copy", accelerator: "CmdOrCtrl+C", role: "copy" },
          { label: "Paste", accelerator: "CmdOrCtrl+V", role: "paste" },
          {
            label: "Select All",
            accelerator: "CmdOrCtrl+A",
            role: "selectAll"
          }
        ]
      },
      {
        label: "Utilities",
        submenu: [
          {
            label: "Sync Media File to DB",
            click: () => {
              const localRoot = getLocalRoot();
              if (!localRoot) {
                dialog.showErrorBox("Not set", "You must set local media directory in preferences");
                return;
              }

              dialog.showOpenDialog({ properties: ["openFile"] }).then((res) => {
                if (!res.canceled)
                  mainWindow.webContents.send("onSyncMedia", {
                    addType: MediaAddType.Sync,
                    processPath: path.parse(res.filePaths[0]).dir,
                    files: [res.filePaths[0]]
                  });
              });
            }
          },
          {
            label: "Sync Media Folder to DB",
            click: () => {
              const localRoot = getLocalRoot();
              if (!localRoot) {
                dialog.showErrorBox("Not set", "You must set local media directory in preferences");
                return;
              }

              dialog.showOpenDialog({ properties: ["openDirectory"] }).then((res) => {
                if (!res.canceled) {
                  const dList = fs.readdirSync(res.filePaths[0]);

                  if (!dList.length) {
                    dialog.showErrorBox("No files", "No files to process in this directory");
                    return;
                  }

                  mainWindow.webContents.send("onSyncMedia", {
                    addType: MediaAddType.Sync,
                    processPath: res.filePaths[0],
                    files: dList.filter((r) =>
                      fs.lstatSync(path.resolve(res.filePaths[0], r)).isFile()
                    )
                  });
                }
              });
            }
          },
          {
            label: "Add Youtube Video or Playlist",
            click: () => {
              const localRoot = getLocalRoot();
              if (!localRoot) {
                dialog.showErrorBox("Not set", "You must set local media directory in preferences");
                return;
              }

              dialog
                .showOpenDialog({
                  properties: ["openDirectory"],
                  title: "Directory to download files"
                })
                .then((res) => {
                  if (!res.canceled) {
                    mainWindow.webContents.send("onYoutubeEntry", res.filePaths[0]);
                  }
                });
            }
          }
        ]
      },
      { role: "viewMenu" },
      { label: "Help", submenu: [{ role: "about" }] }
    ])
  );

  mainWindow.webContents.session.webRequest.onBeforeSendHeaders((details, callback) => {
    const { requestHeaders } = details;
    const apiUrl = storage.get("apiUrl");

    upsertKeyValue(requestHeaders, "Access-Control-Allow-Origin", [apiUrl]);
    callback({ requestHeaders });
  });

  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    const apiUrl = storage.get("apiUrl");
    const storageUrl = storage.get("storageUrl");

    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [
          `default-src 'self' ${apiUrl} ${storageUrl} 'unsafe-inline' data: blob: lofile:; connect-src * 'unsafe-inline' data: blob: lofile:;`
        ]
      }
    });
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

const getLocalRoot = (): string => {
  const focusedWindow = BrowserWindow.getFocusedWindow()?.webContents;

  if (focusedWindow) {
    const localRoot = storage.get("localMediaDir");

    if (typeof localRoot === "string") {
      focusedWindow.send("onLocalMediaDir", localRoot);
      return localRoot;
    }
  }

  return "";
};

const getApiUrl = (): string => {
  const apiUrl = storage.get("apiUrl");

  return typeof apiUrl === "string" ? apiUrl : "";
};

const getStorageUrl = (): string => {
  const storageUrl = storage.get("storageUrl");

  return typeof storageUrl === "string" ? storageUrl : "";
};

const getListenBrainzToken = (): string => {
  const listenBrainzToken = storage.get("listenBrainzToken");

  return typeof listenBrainzToken === "string" ? listenBrainzToken : "";
};

// The LAN address mobile devices use to connect for remote play. We surface the
// first non-internal IPv4 interface; falls back to the hostname if none found.
const getRemoteAddress = (): string => {
  const interfaces = os.networkInterfaces();

  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] ?? []) {
      if (iface.family === "IPv4" && !iface.internal) return `${iface.address}:${REMOTE_PORT}`;
    }
  }

  return `${os.hostname()}:${REMOTE_PORT}`;
};

ipcMain.handle("invokeLocalMediaPick", async () => {
  const res = await dialog.showOpenDialog({ properties: ["openDirectory"] });

  if (!res.canceled) {
    storage.set("localMediaDir", res.filePaths[0]);
    return res.filePaths[0];
  }

  return "";
});

ipcMain.handle("invokeSaveApiUrl", async (event, data) => {
  storage.set("apiUrl", data);
});

ipcMain.handle("invokeSaveStorageUrl", async (event, data) => {
  storage.set("storageUrl", data);
});

ipcMain.handle("invokeSaveListenBrainzToken", async (event, data) => {
  storage.set("listenBrainzToken", data);
});

ipcMain.handle("invokeSaveScreenshot", async (event, data: string) => {
  const { filePath } = await dialog.showSaveDialog({
    filters: [{ name: "PNG image", extensions: ["png"] }]
  });

  if (filePath) {
    fs.writeFileSync(filePath, Buffer.from(data, "base64"));
  }
});

ipcMain.handle(
  "invokeDownloadMedia",
  async (event, data: { id: string; url: string; location: string }) => {
    const { id, url, location } = data;
    const localRoot = getLocalRoot();

    if (!localRoot) throw new Error("Local media directory is not set");

    // `location` is the raw relative path stored on the server; mirror it under
    // the local media directory so downloaded files match the remote layout.
    const targetPath = path.join(localRoot, location);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });

    const res = await axios({ url, method: "GET", responseType: "stream" });

    const total = Number(res.headers["content-length"]) || 0;
    let loaded = 0;

    res.data.on("data", (chunk: Buffer) => {
      loaded += chunk.length;
      event.sender.send("onDownloadProgress", { id, loaded, total });
    });

    const writer = fs.createWriteStream(targetPath);
    res.data.pipe(writer);

    await new Promise<void>((resolve, reject) => {
      writer.on("finish", resolve);
      writer.on("error", reject);
      res.data.on("error", reject);
    });

    return targetPath;
  }
);

// Report where a media file already sits in the local media directory, if it does.
// Playback calls this for every track so a copy that is on disk but not flagged — added
// by hand, downloaded before the media directory moved, or flagged then lost — is
// discovered and the renderer can correct its `localLocation`. Returns "" when there is
// nothing playable on disk.
ipcMain.handle(
  "invokeResolveDownload",
  async (event, data: { location: string; stored?: string }) => {
    const localRoot = getLocalRoot();

    if (!localRoot) return "";

    // A path already stored for this item wins while it still resolves; otherwise fall
    // back to where a download of this item would have put the file.
    const candidates = [
      data.stored,
      data.location ? path.join(path.resolve(localRoot), data.location) : ""
    ];

    for (const candidate of candidates) {
      if (!candidate) continue;

      try {
        if (fs.statSync(candidate).isFile()) return candidate;
      } catch {
        // Missing or unreadable: try the next candidate.
      }
    }

    return "";
  }
);

// Remove a previously downloaded file from disk. The renderer clears the media's
// `localLocation` only if this resolves, so a failed delete (e.g. the file is
// locked because it is playing) leaves the item marked as downloaded.
ipcMain.handle("invokeClearDownload", async (event, data: { location: string }) => {
  const localRoot = getLocalRoot();

  if (!localRoot) throw new Error("Local media directory is not set");

  const rootPath = path.resolve(localRoot);
  const targetPath = path.resolve(data.location);

  // The path comes from the renderer's store, so confirm it really is inside the
  // local media directory before deleting anything.
  if (!targetPath.startsWith(rootPath + path.sep))
    throw new Error("Refusing to delete outside the local media directory");

  // `force` keeps an already-missing file from being an error — the point is to
  // end up with nothing there and the flag cleared either way.
  await fs.promises.rm(targetPath, { force: true });

  // Downloads mirror the remote folder layout, so tidy up the album/artist
  // directories they leave behind. rmdir throws on a non-empty directory, which
  // is the signal to stop walking up.
  let dir = path.dirname(targetPath);

  while (dir.startsWith(rootPath + path.sep)) {
    try {
      await fs.promises.rmdir(dir);
    } catch {
      break;
    }
    dir = path.dirname(dir);
  }

  return true;
});

ipcMain.handle(
  "invokeAddMedia",
  async (
    event,
    data: {
      addType: MediaAddType;
      processPath: string;
      files: string[];
      raw: boolean;
      artist?: string;
      year?: number;
    }
  ) => {
    const { processPath, raw, artist, year, files } = data;
    const localRoot = getLocalRoot();

    const albumName = path.parse(processPath).base;
    const lastFile = files[files.length - 1];
    const lPath = path.resolve(processPath, lastFile);
    let media: MediaInput[] = [];

    if (files.length > 0) {
      for (let idx = 0; idx < files.length; idx++) {
        const mPath = path.resolve(processPath, files[idx]);
        const fTokens = path.parse(mPath).name.split("_");
        const lastTokens = path.parse(lPath).name.split("_");
        const fExt = path.parse(mPath).ext;
        const fType = mime.lookup(mPath);
        let metadata: IAudioMetadata | null = null;

        try {
          metadata = await parseFile(mPath);
        } catch (err) {
          //console.log(err);
        }

        if (metadata) {
          let metadataInput: any[] = [];

          if (metadata?.format.duration)
            metadataInput.push({
              name: "totalTime",
              value: Math.floor(metadata.format.duration * 1000)
            });
          if (metadata?.format.bitrate)
            metadataInput.push({
              name: "bitrate",
              value: Math.floor(metadata.format.bitrate / 1000)
            });
          if (metadata?.format.sampleRate)
            metadataInput.push({
              name: "sampleRate",
              value: metadata.format.sampleRate
            });
          if (metadata?.common.artist || artist)
            metadataInput.push({
              name: "artist",
              value: raw ? metadata.common.artist : artist ? artist : metadata.common.artist
            });
          if (metadata?.common.albumartist)
            metadataInput.push({
              name: "albumArtist",
              value: metadata.common.albumartist
            });
          if (metadata?.common.album)
            metadataInput.push({
              name: "album",
              value: metadata.common.album
            });
          if (metadata?.common.genre)
            metadataInput.push({
              name: "genre",
              value: metadata.common.genre[0]
            });
          metadataInput.push({
            name: "year",
            value: metadata?.common.year ? metadata.common.year : year ? year : 0
          });
          metadataInput.push({
            name: "mediatype",
            value: fType
          });
          metadataInput.push({
            name: "size",
            value: fs.statSync(mPath).size
          });
          metadataInput.push({
            name: "location",
            value: mPath.split(localRoot)[1].split(path.sep).join(path.posix.sep)
          });

          metadataInput.push({
            name: "kind",
            value: (() => {
              if (fExt.endsWith("mp4")) return "MPEG-4 video file";
              if (fExt.endsWith("mp3")) return "MPEG audio file";
              return "";
            })()
          });

          if (raw) {
            if (metadata?.common.track.no)
              metadataInput.push({
                name: "mediaNumber",
                value: metadata?.common.track.no
              });
            if (metadata?.common.track.of)
              metadataInput.push({
                name: "mediaCount",
                value: metadata?.common.track.of
              });
            if (metadata?.common.disk.no)
              metadataInput.push({
                name: "diskNumber",
                value: metadata?.common.disk.no
              });
            if (metadata?.common.disk.of)
              metadataInput.push({
                name: "diskCount",
                value: metadata?.common.disk.of
              });
          } else if (fTokens.length === 4) {
            metadataInput.push({
              name: "diskNumber",
              value: parseInt(fTokens[0])
            });
            metadataInput.push({
              name: "diskCount",
              value: parseInt(lastTokens[0])
            });
            metadataInput.push({
              name: "diskName",
              value: fTokens[1]
            });
            metadataInput.push({
              name: "mediaNumber",
              value: parseInt(fTokens[2])
            });
            metadataInput.push({
              name: "album",
              value: albumName
            });
          } else {
            metadataInput.push({
              name: "mediaNumber",
              value: parseInt(fTokens[0])
            });
            metadataInput.push({
              name: "mediaCount",
              value: parseInt(lastTokens[0])
            });
            metadataInput.push({
              name: "album",
              value: albumName
            });
          }

          const stats = fs.statSync(mPath);

          let dateAdded;

          if (stats.birthtimeMs && stats.birthtimeMs > 1000 && stats.birthtimeMs <= stats.mtimeMs) {
            dateAdded = stats.birthtime;
          } else {
            dateAdded = stats.mtime;
          }

          media.push({
            dateModified: new Date(),
            dateAdded,
            mediaType: fExt.endsWith("mp4") ? MediaType.VideoTrack : MediaType.AudioTrack,
            rating: 0,
            name: (() => {
              if (raw)
                return metadata?.common.title ? metadata?.common.title : path.parse(mPath).name;
              else if (fTokens.length === 4) return fTokens[3];
              else return fTokens[1];
            })(),
            metadata: metadataInput,
            tags: [],
            bookmarks: [],
            description: "",
            artwork: []
          });

          event.sender.send("onAddMediaProgress", {
            progress: idx / files.length,
            file: files[idx]
          });
        }
      }
    }

    return media;
  }
);

ipcMain.handle(
  "invokeYoutubeFetch",
  async (
    event,
    data: {
      yID: string;
      isPlaylist: boolean;
      processPath: string;
      downloadMedia?: MediaInput[];
    }
  ) => {
    const { yID, isPlaylist, processPath, downloadMedia } = data;

    let ytMedia: MediaInput[] = [];
    const localRoot = getLocalRoot();

    if (downloadMedia) {
      for (let idx = 0; idx < downloadMedia.length; idx++) {
        const youtubeID = downloadMedia[idx].metadata.find((m) => m.name === "youtubeID")?.value;

        if (youtubeID) {
          try {
            const ytInfo = await ytGetInfo(
              app.getAppPath(),
              `http://www.youtube.com/watch?v=${youtubeID}`
            );

            if (ytInfo._type === "playlist") throw new Error("Playlist instead of video");

            const location = `${processPath.split(localRoot)[1]}/${sanitize(ytInfo.title)}.mp4`;

            const ext = getFileExtension(ytInfo.thumbnail);
            const artLocation = `/artwork/${sanitize(ytInfo.title)}${ext}`;

            ytMedia.push({
              name: ytInfo.title,
              artwork: [artLocation],
              description: ytInfo.description || "",
              dateAdded: new Date(ytInfo.timestamp * 1000),
              bookmarks:
                ytInfo.chapters?.map((c) => ({
                  note: c.title,
                  time: c.start_time
                })) || [],
              mediaType: MediaType.VideoTrack,
              metadata: [
                ...downloadMedia[idx].metadata,
                {
                  name: "location",
                  value: location
                },
                {
                  name: "year",
                  value: new Date(ytInfo.timestamp * 1000).getFullYear()
                }
              ],
              dateModified: new Date(),
              rating: 0,
              tags: ytInfo.tags
            });

            const res = await axios({
              url: ytInfo.thumbnail,
              method: "GET",
              responseType: "stream"
            });

            const writer = fs.createWriteStream(localRoot + artLocation);
            console.log(localRoot + artLocation);
            res.data.pipe(writer);

            await new Promise<void>((resolve, reject) => {
              writer.on("finish", resolve);
              writer.on("error", reject);
            });

            const code = await ytDownload(event, app.getAppPath(), youtubeID, localRoot + location);

            if (!code) {
              event.sender.send("onYoutubeProgress", {
                vID: youtubeID,
                progress: 1
              });
            }
          } catch (err) {
            console.log(err);
          }
        }
      }

      return ytMedia;
    }

    if (isPlaylist) {
      try {
        const ytPlaylist = await ytGetInfo(
          app.getAppPath(),
          `http://www.youtube.com/watch?v=${yID}`
        );

        if (ytPlaylist._type !== "playlist") throw new Error("Video instead of playlist");

        ytMedia = ytPlaylist.entries.map((itm, idx) => ({
          rating: 0,
          name: itm.title,
          bookmarks: [],
          mediaType: MediaType.VideoTrack,
          description: "",
          artwork: [],
          metadata: [
            {
              name: "artist",
              value: itm.uploader
            },
            {
              name: "youtubeID",
              value: itm.id
            },
            { name: "album", value: ytPlaylist.title },
            { name: "mediaNumber", value: idx + 1 },
            { name: "mediaCount", value: ytPlaylist.entries.length }
          ],
          dateAdded: new Date(),
          tags: [],
          dateModified: new Date()
        }));
      } catch (err) {
        console.log(err);
      }
    } else {
      try {
        const res = await ytGetInfo(app.getAppPath(), `http://www.youtube.com/watch?v=${yID}`);

        if (res._type === "playlist") throw new Error("Playlist instead of video");

        ytMedia = [
          {
            name: res.title,
            artwork: [],
            description: res.description || "",
            dateAdded: new Date(res.timestamp * 1000),
            bookmarks:
              res.chapters?.map((c) => ({
                note: c.title,
                time: c.start_time
              })) || [],
            mediaType: MediaType.VideoTrack,
            metadata: [
              {
                name: "artist",
                value: res.uploader
              },
              {
                name: "youtubeID",
                value: res.id
              }
            ],
            dateModified: new Date(),
            rating: 0,
            tags: res.tags ? res.tags : []
          }
        ];
      } catch (err) {
        console.log(err);
      }
    }

    return ytMedia;
  }
);

ipcMain.handle("invokeSaveTestRun", async (event, data: Media[]) => {
  dialog.showSaveDialog({ filters: [{ name: "JSON", extensions: ["json"] }] }).then((res) => {
    if (!res.canceled) fs.writeFileSync(res.filePath, JSON.stringify(data, null, 2));
  });
});

const parseMediaFile = (filePath: string) => {
  const fType = mime.lookup(filePath);
  const fileUrl = toLocalFileUrl(filePath);

  parseFile(filePath).then((metadata) => {
    let metadataInput = [];

    if (metadata.format.duration)
      metadataInput.push({
        name: "totalTime",
        value: Math.floor(metadata.format.duration * 1000)
      });
    if (metadata.format.bitrate)
      metadataInput.push({
        name: "bitrate",
        value: Math.floor(metadata.format.bitrate / 1000)
      });
    if (metadata.format.sampleRate)
      metadataInput.push({
        name: "sampleRate",
        value: metadata.format.sampleRate
      });
    if (metadata.common.artist)
      metadataInput.push({
        name: "artist",
        value: metadata.common.artist
      });
    if (metadata.common.albumartist)
      metadataInput.push({
        name: "albumArtist",
        value: metadata.common.albumartist
      });
    if (metadata.common.album)
      metadataInput.push({
        name: "album",
        value: metadata.common.album
      });
    if (metadata.common.genre)
      metadataInput.push({
        name: "genre",
        value: metadata.common.genre[0]
      });
    if (metadata.common.year)
      metadataInput.push({
        name: "year",
        value: metadata.common.year
      });
    if (metadata.common.track.no)
      metadataInput.push({
        name: "mediaNumber",
        value: metadata.common.track.no
      });
    if (metadata.common.track.of)
      metadataInput.push({
        name: "mediaCount",
        value: metadata.common.track.of
      });
    if (metadata.common.disk.no)
      metadataInput.push({
        name: "diskNumber",
        value: metadata.common.disk.no
      });
    if (metadata.common.disk.of)
      metadataInput.push({
        name: "diskCount",
        value: metadata.common.disk.of
      });
    if (metadata.common.picture)
      metadataInput.push({
        name: "artworkCount",
        value: metadata.common.picture.length
      });
    metadataInput.push({
      name: "mediatype",
      value: fType
    });
    metadataInput.push({
      name: "size",
      value: 0
    });
    metadataInput.push({
      name: "location",
      value: fileUrl
    });

    metadataInput.push({
      name: "kind",
      value: (() => {
        if (fileUrl.endsWith("mp4")) return "MPEG-4 video file";
        if (fileUrl.endsWith("mp3")) return "MPEG audio file";
        return "";
      })()
    });
    const media: Media = {
      _id: randomUUID(),
      dateModified: new Date(),
      dateAdded: new Date(),
      mediaType: fileUrl.endsWith("mp3") ? 0 : 1,
      rating: 0,
      name: metadata.common.title ? metadata.common.title : fileUrl.split(".")[0],
      metadata: metadataInput,
      tags: [],
      parents: [],
      bookmarks: [],
      artwork: [],
      description: ""
    };

    return media;
  });
};
