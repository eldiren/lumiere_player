import { Appearance, Platform } from "react-native";
import { NativeStackNavigationOptions } from "expo-router";
import NotificationButton from "@/components/NotificationButton";
import colors from "@/utils/tokens";

const scheme = Appearance.getColorScheme();

const getBlur = (): "light" | "dark" | undefined => {
  
  let version = 0  
  if (Platform.OS !== "ios") return undefined;

  version = parseInt(Platform.Version as string, 10);
  if (version >= 26) return undefined;

  return scheme === "light" ? "light": "dark"
}

const largeHeader: NativeStackNavigationOptions = {
  headerLargeTitleEnabled: true,
  headerTitleAlign: "left",
  headerTitleStyle: {
    color: scheme === "light" ? colors.textLightZinc800 : colors.textDarkZinc200,
  },
  headerTransparent: Platform.OS === "ios",
  headerBlurEffect: getBlur(),
  headerShadowVisible: false,
  headerRight: () => <NotificationButton />
};

export default largeHeader;
