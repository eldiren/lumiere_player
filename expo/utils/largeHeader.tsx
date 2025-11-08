import { Appearance, Platform } from "react-native";
import { NativeStackNavigationOptions } from "@react-navigation/native-stack";
import NotificationButton from "@/components/NotificationButton";
import colors from "@/utils/tokens";

const scheme = Appearance.getColorScheme();

const largeHeader: NativeStackNavigationOptions = {
  headerLargeTitle: true,
  headerTitleAlign: "left",
  headerTitleStyle: {
    color: scheme === "light" ? colors.textLightZinc800 : colors.textDarkZinc200
  },
  headerTransparent: Platform.OS === "ios",
  headerBlurEffect: "prominent",
  headerShadowVisible: false,
  headerRight: () => <NotificationButton />
};

export default largeHeader;
