import { largeHeader } from "@/utils";
import { Stack } from "expo-router";

// expo-router 58 seeds each stack's first screen from the file system (shortest route name
// first), not from the order of <Stack.Screen> below, and NativeTabs preloads every tab at launch.
// Without an explicit anchor this stack would start on "playlist" instead.
export const unstable_settings = { anchor: "playlists" };

const PlaylistLayout = () => {
  return (
    <Stack>
      <Stack.Screen
        name="playlists"
        options={{
          title: "Playlists",
          ...largeHeader
        }}
      />
      <Stack.Screen
        name="playlist"
        options={({ route }) => ({
          title: (route.params as { name?: string } | undefined)?.name ?? "Playlist",
          ...largeHeader
        })}
      />
    </Stack>
  );
};

export default PlaylistLayout;
