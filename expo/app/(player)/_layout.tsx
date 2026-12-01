import { NativeTabs } from "expo-router/native-tabs";
import { Platform, View } from "react-native";
import FloatingPlayer, { FloatingPlayerAccessory } from "@/components/FloatingPlayer";
import { usePlayCounter } from "@/hooks/usePlayCounter";
import { Drawer } from "react-native-drawer-layout";
import { useAppProvider } from "@/components/AppProvider";
import AppNotifications from "@/components/AppNotifications";

// SF Symbols on iOS, Material Symbols on Android (`md`, rendered natively via expo-symbols).
// Both are drawn and tinted by the system, so no vector-icon rasterisation is needed.
const TAB_ICONS = {
  media: { sf: "music.note", md: "music_note" },
  playlist: { sf: "music.note.list", md: "playlist_play" },
  search: { sf: "magnifyingglass", md: "search" },
  remote: { sf: "appletvremote.gen4", md: "settings_remote" },
  settings: { sf: "gearshape", md: "settings" }
} as const;

// The tab bar bottom accessory is iOS 26+ only: react-native-screens compiles it out below that,
// and Android has no equivalent. Everywhere else the mini player stays a card over the tab bar.
const HAS_BOTTOM_ACCESSORY = Platform.OS === "ios" && parseInt(String(Platform.Version), 10) >= 26;

const MainLayout = () => {
  const { isOpenNotificationDrawer, setIsOpenNotificationDrawer, displayedMedia } =
    useAppProvider();

  // Counted here, once, not in the mini player: the accessory renders more than one copy of it.
  usePlayCounter();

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
      {/* `onScrollDown` lets iOS 26 collapse the tab bar while scrolling, moving the player inline. */}
      <NativeTabs minimizeBehavior="onScrollDown">
        {HAS_BOTTOM_ACCESSORY && displayedMedia && (
          <NativeTabs.BottomAccessory>
            <FloatingPlayerAccessory />
          </NativeTabs.BottomAccessory>
        )}
        <NativeTabs.Trigger name="(media)">
          <NativeTabs.Trigger.Label>Media</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...TAB_ICONS.media} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(playlist)">
          <NativeTabs.Trigger.Label>Playlist</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...TAB_ICONS.playlist} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(search)">
          <NativeTabs.Trigger.Label>Search</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...TAB_ICONS.search} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(remote)">
          <NativeTabs.Trigger.Label>Remote</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...TAB_ICONS.remote} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(settings)">
          <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...TAB_ICONS.settings} />
        </NativeTabs.Trigger>
      </NativeTabs>
      {!HAS_BOTTOM_ACCESSORY && <FloatingPlayer className="absolute bottom-[86] left-8 right-8" />}
    </Drawer>
  );
};

export default MainLayout;
