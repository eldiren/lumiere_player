import { TouchableOpacity, View, Text } from "react-native";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { useAppProvider } from "@/components/AppProvider";
import headerIconColor from "@/utils/headerIconColor";

const NotificationButton: React.FC = () => {
  const {
    setIsOpenNotificationDrawer,
    notificationManager: { notifications }
  } = useAppProvider();

  return (
    <TouchableOpacity onPress={() => setIsOpenNotificationDrawer(true)}>
      <MaterialIcons name="notifications" size={32} color={headerIconColor} />
      {notifications.length > 0 && (
        <View className="absolute -end-1 inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-red-500 dark:border-gray-900">
          <Text className="text-xs font-bold text-white">{notifications.length}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
};

export default NotificationButton;
