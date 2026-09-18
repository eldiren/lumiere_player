import { NativeTabs } from "expo-router/unstable-native-tabs";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { Platform, View, type ImageSourcePropType } from "react-native";
import type { SFSymbol } from "sf-symbols-typescript";
import FloatingPlayer from "@/components/FloatingPlayer";
import { Drawer } from "react-native-drawer-layout";
import { useAppProvider } from "@/components/AppProvider";
import AppNotifications from "@/components/AppNotifications";

// iOS renders SF Symbols natively in the tab bar: no rasterisation, correct optical weight, and
// the system handles tinting for selected/unselected. Android has no SF Symbols, so it falls back
// to a MaterialIcons glyph rasterised to an image.
//
// That fallback needs a workaround. @react-native-vector-icons v12 rasterises through Expo's
// ExpoFontUtils.renderToImageAsync, which resolves to an image object ({ uri, width, height,
// scale }), but its get-image-source.js still assumes the old native module's string path and
// builds `{ uri: <that object>, scale }`. The result is an ImageSource whose `uri` is an object
// rather than a string, which React Native cannot load — so the tab renders no icon at all, with
// no error. Unwrap it before handing it over.
const materialTabIcon = (name: string): Promise<ImageSourcePropType> =>
  (MaterialIcons as any)
    .getImageSource(name, 24, "white")
    .then((src: any) => (src && typeof src.uri === "object" ? src.uri : src));

// Built once at module scope on purpose: NativeTabs re-reads `src` on every render, and handing it
// a fresh promise each time would make it reload the icon forever.
const tabIcon = (sf: SFSymbol, material: string) =>
  Platform.OS === "ios" ? { sf } : { src: materialTabIcon(material) };

const TAB_ICONS = {
  media: tabIcon("music.note", "music-note"),
  playlist: tabIcon("music.note.list", "playlist-play"),
  search: tabIcon("magnifyingglass", "search"),
  remote: tabIcon("appletvremote.gen4", "settings-remote"),
  settings: tabIcon("gearshape", "settings")
};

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
      <FloatingPlayer className="absolute bottom-[86] left-8 right-8" />
    </Drawer>
  );
};

export default MainLayout;
