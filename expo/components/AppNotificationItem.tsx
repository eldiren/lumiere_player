import { NotificationType } from "@/interfaces/types";
import { TouchableOpacity, View, Text } from "react-native";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { MovingText } from "@/components/MovingText";
import { useAppProvider } from "./AppProvider";
import { colors } from "@/utils";
import AppLinearProgress from "./AppLinearProgress";

// `total` is 0 until the transfer reports its first progress event, so guard
// the division — NaN would produce an invalid width on the bar.
const progressFraction = (loaded: number, total: number) => {
  return total > 0 ? loaded / total : 0;
};

const NotificationItem: React.FC<{ notification: NotificationType }> = ({ notification }) => {
  const {
    notificationManager: { removeNotification, retryNotification }
  } = useAppProvider();

  return (
    <View className="flex flex-col gap-2">
      <View className="overflow-hidden p-4">
        <MovingText
          className="text-xl text-zinc-800 dark:text-zinc-200"
          text={notification.note ?? ""}
          animationThreshold={25}
        />
      </View>
      <View>
        {notification.failed ? (
          <View className="flex flex-row items-center gap-2 px-4">
            <Text className="text-xl text-red-600 dark:text-red-400">Failed</Text>
            <TouchableOpacity
              accessibilityLabel={`Retry ${notification.note}`}
              onPress={() => retryNotification(notification.id)}>
              <MaterialIcons name="replay" size={32} color={colors.iconsZinc500} />
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityLabel={`Remove ${notification.note}`}
              onPress={() => removeNotification(notification.id)}>
              <MaterialIcons name="close" size={32} color={colors.iconsZinc500} />
            </TouchableOpacity>
          </View>
        ) : notification.completed ? (
          <View className="flex flex-row gap-2 px-4">
            <Text className="text-xl text-zinc-800 dark:text-zinc-200">Completed</Text>
            <TouchableOpacity
              accessibilityLabel={`Remove ${notification.note}`}
              onPress={() => removeNotification(notification.id)}>
              <MaterialIcons name="close" size={32} color={colors.iconsZinc500} />
            </TouchableOpacity>
          </View>
        ) : (
          <View className="flex flex-row items-center gap-2">
            <AppLinearProgress
              progress={progressFraction(notification.loaded, notification.total)}
            />
          </View>
        )}
      </View>
      <View className="h-1 border-b-2 border-b-zinc-300 dark:border-b-zinc-700" />
    </View>
  );
};

export default NotificationItem;
