import type { Configuration } from 'electron-builder';

const config: Configuration = {
  "appId": "com.lolumi.lumiereplayer",
  "productName": "Lumiere Player",
  "copyright": "Copyright © 2026 Logiciel Lumiere",
  "directories": {
    "buildResources": "resources"
  },
  "files": ["assets/**/*", "build/**/*", "build-electron/**/*"],
  "extraResources": ["build-electron/preload.cjs"],
  "asarUnpack": ["assets/appIcon.png"],
  "linux": {
    "target": ["AppImage", "flatpak"],
    "icon": "assets/appIcon.png",
    "category": "Utility",
    "syncDesktopName": true,
    "desktop": {
      "entry": {
        "Name": "Lumiere Player",
        "Icon": "lumiere-player",
        "Comment": "Lumiere Player is a web and desktop based modern audio/video player. It supports users, notes, bookmarks, local, and remote play.",
        "Categories": "Utility;Multimedia",
        "Keywords": "bookmarks;media;video",
        "StartupWMClass": "com.lolumi.lumiereplayer",
        "Terminal": "false",
        "Type": "Application"
      }
    }
  },
  "mac": {
    "category": "public.app-category.entertainment",
    "target": "dmg",
    "icon": "assets/appIcon.png"
  },
  "nsis": {
    "allowElevation": true,
    "oneClick": false,
    "allowToChangeInstallationDirectory": true
  },
  "win": {
    "target": ["nsis", "portable"],
    "icon": "assets/appIcon.ico"
  }
}

export default config;