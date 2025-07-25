import { Stack } from "expo-router";

const MediaInfoLayout = () => {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen
        name="index"
        options={{
          headerTitle: "Media Menu",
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
        name="editinfo"
        options={{
          headerTitle: "Edit Media",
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

export default MediaInfoLayout;
