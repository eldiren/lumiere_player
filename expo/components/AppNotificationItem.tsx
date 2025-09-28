import { NotificationType } from "@/interfaces/types";
import { TouchableOpacity, View, Text } from "react-native";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { MovingText } from "@/components/MovingText";
import { useAppProvider } from "./AppProvider";
import { colors } from "@/utils";
import AppLinearProgress from "./AppLinearProgress";

const NotificationItem: React.FC<{ notification: NotificationType }> = ({ notification }) => {
  const {
    notificationManager: { removeNotification }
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
        {notification.completed ? (
          <View className="flex flex-row gap-2 px-4">
            <Text className="text-xl text-zinc-800 dark:text-zinc-200">Completed</Text>
            <TouchableOpacity onPress={() => removeNotification(notification.id)}>
              <MaterialIcons name="close" size={32} color={colors.iconsZinc500} />
            </TouchableOpacity>
          </View>
        ) : (
          <View className="flex flex-row items-center gap-2">
            <AppLinearProgress progress={notification.loaded / notification.total} />
            {notification.failed && (
              <View className="flex flex-row items-center gap-2">
                <TouchableOpacity onPress={() => null}>
                  <MaterialIcons name="replay" size={32} color={colors.iconsZinc500} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => removeNotification(notification.id)}>
                  <MaterialIcons name="close" size={32} color={colors.iconsZinc500} />
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
      </View>
      <View className="h-1 border-b-2 border-b-zinc-300 dark:border-b-zinc-700" />
    </View>
  );
};

export default NotificationItem;
