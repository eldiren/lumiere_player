import DismissPlayerSymbol from "@/components/DismissPlayerSymbol";
import Preferences from "@/components/Preferences";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const PreferencesScreen: React.FC = () => {
  const insets = useSafeAreaInsets();

  return (
    <View
      className="flex flex-1 bg-neutral-200 dark:bg-neutral-800"
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
    >
      <DismissPlayerSymbol />
      <View
        className="flex flex-1 justify-center"
        style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
      >
        <Preferences />
      </View>
    </View>
  );
};

export default PreferencesScreen;
