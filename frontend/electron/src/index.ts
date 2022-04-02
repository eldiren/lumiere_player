import * as mime from "mime-types";
import mm from "music-metadata";

import {
  app,
  BrowserWindow,
  Menu,
  MenuItem,
  nativeImage,
  Tray,
  dialog,
  protocol,
} from "electron";
import { join } from "path";
import electronIsDev from "electron-is-dev";
import electronServe from "electron-serve";
import {
  CapElectronEventEmitter,
  CapacitorSplashScreen,
  getCapacitorConfig,
  setupCapacitorElectronPlugins,
  setupElectronDeepLinking,
} from "@capacitor-community/electron";

// Get Config options from capacitor.config file
const CapacitorFileConfig = getCapacitorConfig();

/////////////////////// Menus and Configs - Modify Freely //////////////////////////////////////////////
const isMac = process.platform === "darwin";
const TrayMenuTemplate = [new MenuItem({ label: "Quit App", role: "quit" })];
const AppMenuBarMenuTemplate = [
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

                focusedWindow.webContents.send("open-file", media);
              });
            }
          });
        },
      },
      { type: "separator" },
      { label: "Open Recent..."},
      { type: "separator" },
      { label: "Preferences" },
      ...(isMac
        ? [
            { type: "separator" },
            { role: "services" },
            { type: "separator" },
            { role: "hide" },
            { role: "hideothers" },
            { role: "unhide" },
          ]
        : []),
      { type: "separator" },
      { role: "quit" },
    ],
  },
  { role: "viewMenu" },
  { label: "Help", submenu: [{ role: "about" }] },
];
const DeepLinkingConfig = {
  customProtocol:
    CapacitorFileConfig.deepLinkingCustomProtocol ?? "mycapacitorapp",
};
////////////////////////////////////////////////////////////////////////////////////////////////////////

// -------------------------------------------------------------------------------------------------- //

/////////////////////// Capacitor Electron Internals Modify At Own risk ////////////////////////////////
class ElectronCapacitorApp {
  private MainWindow: BrowserWindow | null = null;
  private SplashScreen: CapacitorSplashScreen | null = null;
  private TrayIcon: Tray | null = null;
  private loadWebApp;

  constructor() {
    this.loadWebApp = electronServe({
      directory: join(app.getAppPath(), "app"),
      // The scheme can be changed to whatever you'd like (ex: someapp)
      scheme: CapacitorFileConfig.customUrlScheme ?? "capacitor-electron",
    });
  }

  private async loadMainWindow(thisRef: any) {
    await thisRef.loadWebApp(thisRef.MainWindow);
  }

  getMainWindow() {
    return this.MainWindow;
  }

  async init() {
    this.MainWindow = new BrowserWindow({
      show: false,
      webPreferences: {
        nodeIntegration: true,
        contextIsolation: false,
        // Use preload to inject the electron varriant overrides for capacitor plugins.
        // Note: any windows you spawn that you want to include capacitor plugins must have this preload.
        preload: join(
          app.getAppPath(),
          "node_modules",
          "@capacitor-community",
          "electron",
          "dist",
          "runtime",
          "electron-rt.js"
        ),
      },
    });

    this.MainWindow.on("closed", () => {
      if (
        this.SplashScreen &&
        this.SplashScreen.getSplashWindow() &&
        !this.SplashScreen.getSplashWindow().isDestroyed()
      ) {
        this.SplashScreen.getSplashWindow().close();
      }
    });

    if (CapacitorFileConfig.trayIconAndMenuEnabled) {
      this.TrayIcon = new Tray(
        nativeImage.createFromPath(
          join(
            app.getAppPath(),
            "assets",
            process.platform === "win32" ? "appIcon.ico" : "appIcon.png"
          )
        )
      );
      this.TrayIcon.on("double-click", () => {
        if (this.MainWindow) {
          if (this.MainWindow.isVisible()) {
            this.MainWindow.hide();
          } else {
            this.MainWindow.show();
            this.MainWindow.focus();
          }
        }
      });
      this.TrayIcon.on("click", () => {
        if (this.MainWindow) {
          if (this.MainWindow.isVisible()) {
            this.MainWindow.hide();
          } else {
            this.MainWindow.show();
            this.MainWindow.focus();
          }
        }
      });
      this.TrayIcon.setToolTip(app.getName());
      this.TrayIcon.setContextMenu(Menu.buildFromTemplate(TrayMenuTemplate));
    }

    // Setup app windows menu bar
    Menu.setApplicationMenu(
      // @ts-ignore
      Menu.buildFromTemplate(AppMenuBarMenuTemplate)
    );

    if (CapacitorFileConfig.splashScreenEnabled) {
      this.SplashScreen = new CapacitorSplashScreen({
        imageFilePath: join(
          app.getAppPath(),
          "assets",
          CapacitorFileConfig.splashScreenImageName ?? "splash.png"
        ),
        windowWidth: 400,
        windowHeight: 400,
      });
      this.SplashScreen.init(this.loadMainWindow, this);
    } else {
      this.loadMainWindow(this);
    }

    // Link electron plugins in
    setupCapacitorElectronPlugins();

    this.MainWindow.webContents.on("dom-ready", () => {
      if (CapacitorFileConfig.splashScreenEnabled) {
        this.SplashScreen.getSplashWindow().hide();
      }
      if (!CapacitorFileConfig.hideMainWindowOnLaunch) {
        this.MainWindow.show();
      }
      setTimeout(() => {
        if (electronIsDev) {
          this.MainWindow.webContents.openDevTools();
        }
        CapElectronEventEmitter.emit(
          "CAPELECTRON_DeeplinkListenerInitialized",
          ""
        );
      }, 400);
    });
  }
}
const myCapacitorApp = new ElectronCapacitorApp();
if (CapacitorFileConfig.deepLinkingEnabled) {
  setupElectronDeepLinking(myCapacitorApp, DeepLinkingConfig);
}
////////////////////////////////////////////////////////////////////////////////////////////////////////

// Run Application
(async () => {
  await app.whenReady();
  await myCapacitorApp.init();
})();

app.on("window-all-closed", function () {
  // On OS X it is common for applications and their menu bar
  // to stay active until the user quits explicitly with Cmd + Q
  if (process.platform !== "darwin") {
    app.quit();
  }
});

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
