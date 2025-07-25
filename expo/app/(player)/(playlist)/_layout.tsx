import { Stack } from "expo-router";

const PlaylistLayout = () => {
  return (
    <Stack>
      <Stack.Screen
        name="playlists"
        options={{
          headerTitle: "Playlists",
          headerLargeTitle: true,
          headerTitleAlign: "left",
          headerTitleStyle: {
            color: "#E4E4E7"
          },
          headerTransparent: true,
          headerBlurEffect: "prominent",
          headerShadowVisible: false
        }}
      />
      <Stack.Screen
        name="playlist"
        options={({ route }) => ({
          headerTitle: route.params?.name ?? "Playlist",
          headerLargeTitle: true,
          headerTitleAlign: "left",
          headerTitleStyle: {
            color: "#E4E4E7"
          },
          headerTransparent: true,
          headerBlurEffect: "prominent",
          headerShadowVisible: false
        })}
      />
    </Stack>
  );
};

export default PlaylistLayout;
