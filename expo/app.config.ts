import type { ExpoConfig, ConfigContext } from "@expo/config";

const IS_DEV = process.env.APP_VARIANT === "development";
const IS_PREVIEW = process.env.APP_VARIANT === "preview";

const getUniqueIdentifier = () => {
  const identifier = "com.lumiere.player";

  if (IS_DEV) return `${identifier}.dev`;
  if (IS_PREVIEW) return `${identifier}.preview`;

  return identifier;
};

const getAppName = () => {
  const appName = "Lumiere Player";

  if (IS_DEV) return `${appName} (Dev)`;
  if (IS_PREVIEW) return `${appName} (Preview)`;

  return appName;
};

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: getAppName(),
  slug: "LumierePlayer",
  version: "0.7.5",
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: "lumiereplayer",
  userInterfaceStyle: "automatic",
  ios: {
    supportsTablet: true,
    bundleIdentifier: getUniqueIdentifier(),
    associatedDomains: ["webcredentials:player.example.com"],
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSLocalNetworkUsageDescription:
        "Lumiere Player uses the local network to discover and control desktop players.",
      NSBonjourServices: ["_lumiereplayer._tcp"],
      UIFileSharingEnabled: true,
      LSSupportsOpeningDocumentsInPlace: true
    }
  },
  android: {
    package: getUniqueIdentifier(),
    adaptiveIcon: {
      foregroundImage: "./assets/images/adaptive-icon.png",
      backgroundColor: "#ffffff"
    },
    predictiveBackGestureEnabled: true,
    permissions: [
      "android.permission.INTERNET",
      "android.permission.ACCESS_WIFI_STATE",
      "android.permission.CHANGE_WIFI_MULTICAST_STATE"
    ]
  },
  web: {
    bundler: "metro",
    output: "static",
    favicon: "./assets/images/favicon.png"
  },
  plugins: [
    // Adopts the UIScene life cycle, which iOS 27 requires or it aborts the app at launch.
    "./plugins/withIosSceneLifecycle",
    "expo-router",
    [
      "expo-dev-client",
      {
        launchMode: "most-recent"
      }
    ],
    "expo-web-browser",
    "expo-font",
    "expo-image",
    "expo-status-bar",
    [
      "expo-splash-screen",
      {
        image: "./assets/images/splash-icon.png",
        imageWidth: 200,
        resizeMode: "contain",
        backgroundColor: "#ffffff"
      }
    ],
    [
      "expo-image-picker",
      {
        photosPermission: "Lumiere Player uses your photos to set artwork on media.",
        cameraPermission: false,
        microphonePermission: false
      }
    ],
    [
      "expo-video",
      {
        supportsBackgroundPlayback: true,
        supportsPictureInPicture: true
      }
    ]
  ],
  experiments: {
    typedRoutes: true
  },
  extra: {
    router: {},
    eas: {
      projectId: "00000000-0000-0000-0000-000000000000"
    }
  },
  owner: "eldiren"
});
