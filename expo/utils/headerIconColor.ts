import { Platform, PlatformColor, type ColorValue } from "react-native";
import colors from "@/utils/tokens";

// Header bar icons sit on the transparent (liquid glass on iOS 26+) navigation bar, so a fixed
// color loses contrast as content scrolls underneath. iOS's semantic `label` color is re-resolved
// by the glass container to stay legible over light or dark content (and follows dark mode on
// older iOS with the blur header).
const headerIconColor: ColorValue = Platform.select<ColorValue>({
  ios: PlatformColor("label"),
  default: colors.iconsZinc500
});

export default headerIconColor;
