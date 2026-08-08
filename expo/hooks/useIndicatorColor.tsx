import { useColorScheme } from "react-native";
import { colors } from "@/utils";

// Every spinner in the app sits on the same bg-neutral-200 / dark:bg-neutral-900 surface, so a
// single fixed colour is invisible in one scheme or the other. An unset scheme falls back to the
// light colour, matching NativeWind (the `dark:` variant only applies when the scheme is dark).
export const useIndicatorColor = () =>
  useColorScheme() === "dark" ? colors.indicatorDarkZinc100 : colors.indicatorLightZinc800;
