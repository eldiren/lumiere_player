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
  },
  cordova: {},
  electron: {
    splashScreenEnabled: true,
  },
};

export default config;
