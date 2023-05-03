import * as mime from "mime-types";
import mm from "music-metadata";
import { randomUUID } from "crypto";
import type { CapacitorElectronConfig } from "@capacitor-community/electron";
import { ipcMain, MenuItemConstructorOptions } from "electron";
import electronIsDev from "electron-is-dev";
import unhandled from "electron-unhandled";
import Store from "electron-store";
import { autoUpdater } from "electron-updater";

import {
  getCapacitorElectronConfig,
  setupElectronDeepLinking,
} from "@capacitor-community/electron";

import { app, BrowserWindow, MenuItem, dialog, protocol } from "electron";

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

              mm.parseFile(res.filePaths[0]).then((metadata) => {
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
                const media = {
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

          getLocalRoot();
          focusedWindow.send("onPreferences", "Preferences");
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

ipcMain.on("sendLocalMediaPick", (event) => {
  dialog.showOpenDialog({ properties: ["openDirectory"] }).then((res) => {
    if (!res.canceled) {
      storage.set("localMediaDir", res.filePaths[0]);
      event.sender.send("onLocalMediaDir", res.filePaths[0]);
    }
  });
});
