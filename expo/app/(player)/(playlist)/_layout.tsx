import { largeHeader } from "@/utils";
import { Stack } from "expo-router";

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
          title: route.params?.name ?? "Playlist",
          ...largeHeader
        })}
      />
    </Stack>
  );
};

export default PlaylistLayout;
