import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const DismissPlayerSymbol: React.FC = () => {
  const { top } = useSafeAreaInsets();

  return (
    <View className={`absolute left-0 right-0 flex-row justify-center`} style={{ top: top }}>
      <View accessible={false} className="h-2 w-12 rounded bg-zinc-200 opacity-70"></View>
    </View>
  );
};

export default DismissPlayerSymbol;
