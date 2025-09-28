import { largeHeader } from "@/utils";
import { Stack } from "expo-router";

const PlaylistLayout = () => {
  return (
    <Stack>
      <Stack.Screen
        name="playlists"
        options={{
          headerTitle: "Playlists",
          ...largeHeader
        }}
      />
      <Stack.Screen
        name="playlist"
        options={({ route }) => ({
          headerTitle: route.params?.name ?? "Playlist",
          ...largeHeader
        })}
      />
    </Stack>
  );
};

export default PlaylistLayout;
