import { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.lolumi.player",
  appName: "Lumiere Player",
  bundledWebRuntime: false,
  webDir: "build",
  plugins: {
    CapacitorHttp: {
      enabled: true
    }
  },
  cordova: {},
  server: {
    hostname: "player.example.com"
  }
};

export default config;
