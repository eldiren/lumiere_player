import { NativeTabs } from "expo-router/unstable-native-tabs";
import MaterialIcons from "@react-native-vector-icons/material-icons";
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
          <NativeTabs.Trigger.Label>Media</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon src={<NativeTabs.Trigger.VectorIcon family={MaterialIcons} name="music-note" />} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(playlist)">
          <NativeTabs.Trigger.Label>Playlist</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon src={<NativeTabs.Trigger.VectorIcon family={MaterialIcons} name="playlist-play" />} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(search)">
          <NativeTabs.Trigger.Label>Search</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon src={<NativeTabs.Trigger.VectorIcon family={MaterialIcons} name="search" />} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(remote)">
          <NativeTabs.Trigger.Label>Remote</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon src={<NativeTabs.Trigger.VectorIcon family={MaterialIcons} name="settings-remote" />} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(settings)">
          <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon src={<NativeTabs.Trigger.VectorIcon family={MaterialIcons} name="settings" />} />
        </NativeTabs.Trigger>
      </NativeTabs>
      <FloatingPlayer className="absolute bottom-[86] left-8 right-8" />
    </Drawer>
  );
};

export default MainLayout;
