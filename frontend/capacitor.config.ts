import { CapacitorElectronConfig } from "@capacitor-community/electron";

const config: CapacitorElectronConfig = {
  appId: "com.lolumi.player",
  appName: "Lumiere Player",
  bundledWebRuntime: false,
  webDir: "build",
  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
    },
    CapacitorHttp: {
      enabled: true,
    },
  },
  cordova: {},
  electron: {
    splashScreenEnabled: true,
  },
  server: {
    hostname: "player.example.com",
  },
};

export default config;
