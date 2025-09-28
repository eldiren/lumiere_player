import Preferences from "@/components/Preferences";
import { View } from "react-native";

const PreferencesScreen: React.FC = () => {
  return (
    <View className="flex flex-1 justify-center bg-neutral-200 dark:bg-neutral-900">
      <Preferences />
    </View>
  );
};

export default PreferencesScreen;
