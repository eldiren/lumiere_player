import { NativeTabs, Icon, Label, VectorIcon } from "expo-router/unstable-native-tabs";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { View } from "react-native";
import FloatingPlayer from "@/components/FloatingPlayer";
import { Drawer } from "react-native-drawer-layout";
import { useAppProvider } from "@/components/AppProvider";
import AppNotifications from "@/components/AppNotifications";

const MainLayout = () => {
  const { isOpenNotificationDrawer, setIsOpenNotificationDrawer } = useAppProvider();

  return (
    <Drawer
      open={isOpenNotificationDrawer}
      onOpen={() => setIsOpenNotificationDrawer(true)}
      onClose={() => setIsOpenNotificationDrawer(false)}
      renderDrawerContent={() => {
        return (
          <View className="flex flex-1 bg-neutral-300 dark:bg-neutral-900">
            <AppNotifications />
          </View>
        );
      }}>
      <NativeTabs>
        <NativeTabs.Trigger name="(media)">
          <Label>Media</Label>
          <Icon src={<VectorIcon family={MaterialIcons} name="music-note" />} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(playlist)">
          <Label>Playlist</Label>
          <Icon src={<VectorIcon family={MaterialIcons} name="playlist-play" />} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(search)">
          <Label>Search</Label>
          <Icon src={<VectorIcon family={MaterialIcons} name="search" />} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(settings)">
          <Label>Setting</Label>
          <Icon src={<VectorIcon family={MaterialIcons} name="settings" />} />
        </NativeTabs.Trigger>
      </NativeTabs>
      <FloatingPlayer className="absolute bottom-[86] left-8 right-8" />
    </Drawer>
  );
};

export default MainLayout;
