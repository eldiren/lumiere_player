import * as mime from "mime-types";
import { IAudioMetadata, parseFile } from "music-metadata";
import { randomUUID } from "crypto";
import type { CapacitorElectronConfig } from "@capacitor-community/electron";
import { ipcMain, MenuItemConstructorOptions } from "electron";
import electronIsDev from "electron-is-dev";
import unhandled from "electron-unhandled";
import fs from "fs";
import path from "path";
import Store from "electron-store";
import { Media, MediaAddType, MediaInput, MediaType } from "./interfaces/media";
import axios from "axios";
import ytdl from "@distube/ytdl-core";
import ytpl from "ytpl";
import sanitize from "sanitize-filename";
import { autoUpdater } from "electron-updater";
import { app, BrowserWindow, MenuItem, dialog, protocol } from "electron";

import {
  getCapacitorElectronConfig,
  setupElectronDeepLinking,
} from "@capacitor-community/electron";

import {
  ElectronCapacitorApp,
  setupContentSecurityPolicy,
  setupReloadWatcher,
} from "./setup";

const storage = new Store();

const getLocalRoot = (): string => {
  const focusedWindow = BrowserWindow.getFocusedWindow()?.webContents;
  const localRoot = storage.get("localMediaDir");

  if (typeof localRoot === "string") {
    focusedWindow.send("onLocalMediaDir", localRoot);
    return localRoot;
  } else return "";
};

const getApiUrl = (): string => {
  const apiUrl = storage.get("apiUrl");

  return typeof apiUrl === "string" ? apiUrl : ""
};

// Graceful handling of unhandled errors.
unhandled();

// Define our menu templates (these are optional)
const isMac = process.platform === "darwin";
const trayMenuTemplate: (MenuItemConstructorOptions | MenuItem)[] = [
  new MenuItem({ label: "Quit App", role: "quit" }),
];
const appMenuBarMenuTemplate: (MenuItemConstructorOptions | MenuItem)[] = [
  {
    label: isMac ? "Lumiere Player" : "File",
    submenu: [
      {
        label: "Open",
        click: () => {
          const focusedWindow = BrowserWindow.getFocusedWindow();

          dialog.showOpenDialog({ properties: ["openFile"] }).then((res) => {
            if (!res.canceled) {
              const fType = mime.lookup(res.filePaths[0]);
              const fileUrl = "lofile://" + res.filePaths[0];

              parseFile(res.filePaths[0]).then((metadata) => {
                let metadataInput = [];

                if (metadata.format.duration)
                  metadataInput.push({
                    name: "totalTime",
                    value: Math.floor(metadata.format.duration * 1000),
                  });
                if (metadata.format.bitrate)
                  metadataInput.push({
                    name: "bitrate",
                    value: Math.floor(metadata.format.bitrate / 1000),
                  });
                if (metadata.format.sampleRate)
                  metadataInput.push({
                    name: "sampleRate",
                    value: metadata.format.sampleRate,
                  });
                if (metadata.common.artist)
                  metadataInput.push({
                    name: "artist",
                    value: metadata.common.artist,
                  });
                if (metadata.common.albumartist)
                  metadataInput.push({
                    name: "albumArtist",
                    value: metadata.common.albumartist,
                  });
                if (metadata.common.album)
                  metadataInput.push({
                    name: "album",
                    value: metadata.common.album,
                  });
                if (metadata.common.genre)
                  metadataInput.push({
                    name: "genre",
                    value: metadata.common.genre[0],
                  });
                if (metadata.common.year)
                  metadataInput.push({
                    name: "year",
                    value: metadata.common.year,
                  });
                if (metadata.common.track.no)
                  metadataInput.push({
                    name: "mediaNumber",
                    value: metadata.common.track.no,
                  });
                if (metadata.common.track.of)
                  metadataInput.push({
                    name: "mediaCount",
                    value: metadata.common.track.of,
                  });
                if (metadata.common.disk.no)
                  metadataInput.push({
                    name: "diskNumber",
                    value: metadata.common.disk.no,
                  });
                if (metadata.common.disk.of)
                  metadataInput.push({
                    name: "diskCount",
                    value: metadata.common.disk.of,
                  });
                if (metadata.common.picture)
                  metadataInput.push({
                    name: "artworkCount",
                    value: metadata.common.picture.length,
                  });
                metadataInput.push({
                  name: "mediatype",
                  value: fType,
                });
                metadataInput.push({
                  name: "size",
                  value: 0,
                });
                metadataInput.push({
                  name: "location",
                  value: fileUrl,
                });

                metadataInput.push({
                  name: "kind",
                  value: (() => {
                    if (fileUrl.endsWith("mp4")) return "MPEG-4 video file";
                    if (fileUrl.endsWith("mp3")) return "MPEG audio file";
                    return "";
                  })(),
                });
                const media: Media = {
                  _id: randomUUID(),
                  dateModified: new Date(),
                  dateAdded: new Date(),
                  mediaType: fileUrl.endsWith("mp3") ? 0 : 1,
                  rating: 0,
                  name: metadata.common.title
                    ? metadata.common.title
                    : fileUrl.split(".")[0],
                  metadata: metadataInput,
                  tags: [],
                  parents: [],
                  bookmarks: [],
                  artwork: [],
                  description: "",
                };

                focusedWindow.webContents.send("onOpenFile", media);
              });
            }
          });
        },
      },
      { type: "separator" },
      { label: "Open Recent..." },
      { type: "separator" },
      {
        label: "Preferences",
        click: () => {
          const focusedWindow = BrowserWindow.getFocusedWindow()?.webContents;

          focusedWindow.send("onPreferences", { mediaDir: getLocalRoot(), apiUrl: getApiUrl() });
        },
      },
      ...(isMac
        ? ([
          { type: "separator" },
          { role: "services" },
          { type: "separator" },
          { role: "hide" },
          { role: "unhide" },
        ] as any)
        : []),
      { type: "separator" },
      { role: "quit" },
    ],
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
        role: "selectAll",
      },
    ],
  },
  {
    label: "Utilities",
    submenu: [
      {
        label: "Sync Media File to DB",
        click: () => {
          const localRoot = getLocalRoot();
          if (!localRoot) {
            dialog.showErrorBox(
              "Not set",
              "You must set local media directory in preferences"
            );
            return;
          }

          const focusedWindow = BrowserWindow.getFocusedWindow()?.webContents;
          dialog.showOpenDialog({ properties: ["openFile"] }).then((res) => {
            if (!res.canceled)
              focusedWindow.send("onSyncMedia", {
                addType: MediaAddType.Sync,
                processPath: path.parse(res.filePaths[0]).dir,
                files: [res.filePaths[0]],
              });
          });
        },
      },
      {
        label: "Sync Media Folder to DB",
        click: () => {
          const localRoot = getLocalRoot();
          if (!localRoot) {
            dialog.showErrorBox(
              "Not set",
              "You must set local media directory in preferences"
            );
            return;
          }

          const focusedWindow = BrowserWindow.getFocusedWindow()?.webContents;
          dialog
            .showOpenDialog({ properties: ["openDirectory"] })
            .then((res) => {
              if (!res.canceled) {
                const dList = fs.readdirSync(res.filePaths[0]);

                if (!dList.length) {
                  dialog.showErrorBox(
                    "No files",
                    "No files to process in this directory"
                  );
                  return;
                }

                focusedWindow.send("onSyncMedia", {
                  addType: MediaAddType.Sync,
                  processPath: res.filePaths[0],
                  files: dList.filter((r) =>
                    fs.lstatSync(path.resolve(res.filePaths[0], r)).isFile()
                  ),
                });
              }
            });
        },
      },
      {
        label: "Add Youtube Video or Playlist",
        click: () => {
          const localRoot = getLocalRoot();
          if (!localRoot) {
            dialog.showErrorBox(
              "Not set",
              "You must set local media directory in preferences"
            );
            return;
          }

          const focusedWindow = BrowserWindow.getFocusedWindow()?.webContents;
          dialog
            .showOpenDialog({
              properties: ["openDirectory"],
              title: "Directory to download files",
            })
            .then((res) => {
              if (!res.canceled) {
                focusedWindow.send("onYoutubeEntry", res.filePaths[0]);
              }
            });
        },
      },
    ],
  },
  { role: "viewMenu" },
  { label: "Help", submenu: [{ role: "about" }] },
];

// Get Config options from capacitor.config
const capacitorFileConfig: CapacitorElectronConfig =
  getCapacitorElectronConfig();

// Initialize our app. You can pass menu templates into the app here.
// const myCapacitorApp = new ElectronCapacitorApp(capacitorFileConfig);
const myCapacitorApp = new ElectronCapacitorApp(
  capacitorFileConfig,
  trayMenuTemplate,
  appMenuBarMenuTemplate
);

// If deeplinking is enabled then we will set it up here.
if (capacitorFileConfig.electron?.deepLinkingEnabled) {
  setupElectronDeepLinking(myCapacitorApp, {
    customProtocol:
      capacitorFileConfig.electron.deepLinkingCustomProtocol ??
      "mycapacitorapp",
  });
}

// If we are in Dev mode, use the file watcher components.
if (electronIsDev) {
  setupReloadWatcher(myCapacitorApp);
}

// Run Application
(async () => {
  // Wait for electron app to be ready.
  await app.whenReady();
  // Security - Set Content-Security-Policy based on whether or not we are in dev mode.
  setupContentSecurityPolicy(myCapacitorApp.getCustomURLScheme());
  // Initialize our app, build windows, and load content.
  await myCapacitorApp.init();
  // Check for updates if we are in a packaged app.
  //autoUpdater.checkForUpdatesAndNotify();
})();

// Handle when all of our windows are close (platforms have their own expectations).
app.on("window-all-closed", function () {
  // On OS X it is common for applications and their menu bar
  // to stay active until the user quits explicitly with Cmd + Q
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// When the dock icon is clicked.
app.on("activate", async function () {
  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  if (myCapacitorApp.getMainWindow().isDestroyed()) {
    await myCapacitorApp.init();
  }
});

// Place all ipc or other electron api calls and custom functionality under this line

app.on("ready", async () => {
  const protocolName = "lofile";

  protocol.registerFileProtocol(protocolName, (request, callback) => {
    const url = request.url.replace(`${protocolName}://`, "");
    try {
      return callback(decodeURIComponent(url));
    } catch (error) {
      console.error(error);
    }
  });
});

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
              value: Math.floor(metadata.format.duration * 1000),
            });
          if (metadata?.format.bitrate)
            metadataInput.push({
              name: "bitrate",
              value: Math.floor(metadata.format.bitrate / 1000),
            });
          if (metadata?.format.sampleRate)
            metadataInput.push({
              name: "sampleRate",
              value: metadata.format.sampleRate,
            });
          if (metadata?.common.artist || artist)
            metadataInput.push({
              name: "artist",
              value: raw
                ? metadata.common.artist
                : artist
                  ? artist
                  : metadata.common.artist,
            });
          if (metadata?.common.albumartist)
            metadataInput.push({
              name: "albumArtist",
              value: metadata.common.albumartist,
            });
          if (metadata?.common.album)
            metadataInput.push({
              name: "album",
              value: metadata.common.album,
            });
          if (metadata?.common.genre)
            metadataInput.push({
              name: "genre",
              value: metadata.common.genre[0],
            });
          metadataInput.push({
            name: "year",
            value: metadata?.common.year
              ? metadata.common.year
              : year
                ? year
                : 0,
          });
          metadataInput.push({
            name: "mediatype",
            value: fType,
          });
          metadataInput.push({
            name: "size",
            value: fs.statSync(mPath).size,
          });
          metadataInput.push({
            name: "location",
            value: mPath
              .split(localRoot)[1]
              .split(path.sep)
              .join(path.posix.sep),
          });

          metadataInput.push({
            name: "kind",
            value: (() => {
              if (fExt.endsWith("mp4")) return "MPEG-4 video file";
              if (fExt.endsWith("mp3")) return "MPEG audio file";
              return "";
            })(),
          });

          if (raw) {
            if (metadata?.common.track.no)
              metadataInput.push({
                name: "mediaNumber",
                value: metadata?.common.track.no,
              });
            if (metadata?.common.track.of)
              metadataInput.push({
                name: "mediaCount",
                value: metadata?.common.track.of,
              });
            if (metadata?.common.disk.no)
              metadataInput.push({
                name: "diskNumber",
                value: metadata?.common.disk.no,
              });
            if (metadata?.common.disk.of)
              metadataInput.push({
                name: "diskCount",
                value: metadata?.common.disk.of,
              });
          } else if (fTokens.length === 4) {
            metadataInput.push({
              name: "diskNumber",
              value: parseInt(fTokens[0]),
            });
            metadataInput.push({
              name: "diskCount",
              value: parseInt(lastTokens[0]),
            });
            metadataInput.push({
              name: "diskName",
              value: fTokens[1],
            });
            metadataInput.push({
              name: "mediaNumber",
              value: parseInt(fTokens[2]),
            });
            metadataInput.push({
              name: "album",
              value: albumName,
            });
          } else {
            metadataInput.push({
              name: "mediaNumber",
              value: parseInt(fTokens[0]),
            });
            metadataInput.push({
              name: "mediaCount",
              value: parseInt(lastTokens[0]),
            });
            metadataInput.push({
              name: "album",
              value: albumName,
            });
          }

          media.push({
            dateModified: new Date(),
            dateAdded: fs.statSync(mPath).birthtime,
            mediaType: fExt.endsWith("mp4")
              ? MediaType.VideoTrack
              : MediaType.AudioTrack,
            rating: 0,
            name: (() => {
              if (raw)
                return metadata?.common.title
                  ? metadata?.common.title
                  : path.parse(mPath).name;
              else if (fTokens.length === 4) return fTokens[3];
              else return fTokens[1];
            })(),
            metadata: metadataInput,
            tags: [],
            bookmarks: [],
            description: "",
            artwork: [],
          });

          event.sender.send("onAddMediaProgress", {
            progress: idx / files.length,
            file: files[idx],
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
        const youtubeID = downloadMedia[idx].metadata.find(
          (m) => m.name === "youtubeID"
        )?.value;

        if (youtubeID) {
          try {
            const ytInfo = await ytdl.getInfo(
              `http://www.youtube.com/watch?v=${youtubeID}`
            );

            const location = `${processPath.split(localRoot)[1]}/${sanitize(
              ytInfo.videoDetails.title
            )}.mp4`;

            ytMedia.push({
              name: ytInfo.videoDetails.title,
              artwork: [],
              description: ytInfo.videoDetails.description,
              dateAdded: new Date(ytInfo.videoDetails.publishDate),
              bookmarks: ytInfo.videoDetails.chapters.map((c) => ({
                note: c.title,
                time: c.start_time,
              })),
              mediaType: MediaType.VideoTrack,
              metadata: [
                ...downloadMedia[idx].metadata,
                {
                  name: "location",
                  value: location,
                },
                {
                  name: "year",
                  value: new Date(
                    ytInfo.videoDetails.publishDate
                  ).getFullYear(),
                },
              ],
              dateModified: new Date(),
              rating: 0,
              tags: ytInfo.videoDetails.keywords
                ? ytInfo.videoDetails.keywords
                : [],
            });

            const ytStream = ytdl(
              `http://www.youtube.com/watch?v=${youtubeID}`,
              { filter: "audioandvideo", quality: "highestvideo" }
            );

            ytStream.pipe(fs.createWriteStream(localRoot + location));

            ytStream.on("response", (res) => {
              let totalSize = res.headers["content-length"];
              let dataRead = 0;

              res.on("data", (data) => {
                dataRead += data.length;
                let percent = dataRead / totalSize;

                event.sender.send("onYoutubeProgress", {
                  vID: youtubeID,
                  progress: percent,
                });
              });
            });

            const code = await new Promise((res) => ytStream.on("end", res));

            if (!code) {
              event.sender.send("onYoutubeProgress", {
                vID: youtubeID,
                progress: 1,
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
        const ytPlaylist = await ytpl(yID);

        ytMedia = ytPlaylist.items.map((itm, idx) => ({
          rating: 0,
          name: itm.title,
          bookmarks: [],
          mediaType: MediaType.VideoTrack,
          description: "",
          artwork: [],
          metadata: [
            {
              name: "artist",
              value: itm.author.name,
            },
            {
              name: "youtubeID",
              value: itm.id,
            },
            { name: "album", value: ytPlaylist.title },
            { name: "mediaNumber", value: idx + 1 },
            { name: "mediaCount", value: ytPlaylist.items.length },
          ],
          dateAdded: new Date(),
          tags: [],
          dateModified: new Date(),
        }));
      } catch (err) {
        console.log(err);
      }
    } else {
      try {
        const res = await ytdl.getInfo(
          `https://www.youtube.com/watch?v=${yID}`
        );

        ytMedia = [
          {
            name: res.videoDetails.title,
            artwork: [],
            description: res.videoDetails.description,
            dateAdded: new Date(res.videoDetails.publishDate),
            bookmarks: res.videoDetails.chapters.map((c) => ({
              note: c.title,
              time: c.start_time,
            })),
            mediaType: MediaType.VideoTrack,
            metadata: [
              {
                name: "artist",
                value: res.videoDetails.author.name,
              },
              {
                name: "youtubeID",
                value: res.videoDetails.videoId,
              },
            ],
            dateModified: new Date(),
            rating: 0,
            tags: res.videoDetails.keywords ? res.videoDetails.keywords : [],
          },
        ];
      } catch (err) {
        console.log(err);
      }
    }

    return ytMedia;
  }
);
