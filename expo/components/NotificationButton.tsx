import { TouchableOpacity } from "react-native";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { useAppProvider } from "@/components/AppProvider";
import colors from "@/utils/tokens";

const NotificationButton: React.FC = () => {
  const { setIsOpenNotificationDrawer } = useAppProvider();

  return (
    <TouchableOpacity onPress={() => setIsOpenNotificationDrawer(true)}>
      <MaterialIcons name="notifications" size={32} color={colors.iconsZinc500} />
    </TouchableOpacity>
  );
};

export default NotificationButton;
