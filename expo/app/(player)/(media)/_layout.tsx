import { Stack } from "expo-router";

const MediaLayout = () => {
  return (
    <Stack>
      <Stack.Screen
        name="media"
        options={{
          headerTitle: "Media",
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
    </Stack>
  );
};

export default MediaLayout;
