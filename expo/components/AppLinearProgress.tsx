import { View } from "react-native";

const AppLinearProgress: React.FC<{ className?: string; progress: number }> = ({
  progress,
  className
}) => {
  return (
    <View className={`w-full ${className}`}>
      <View className="relative h-2 w-full rounded bg-zinc-700" />
      <View
        className={`absolute h-2 rounded bg-zinc-400 dark:bg-neutral-200`}
        style={{ width: `${progress * 100}%` }}
      />
    </View>
  );
};

export default AppLinearProgress;
