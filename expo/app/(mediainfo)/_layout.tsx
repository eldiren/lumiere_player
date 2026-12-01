import { largeHeader } from "@/utils";
import { Stack } from "expo-router";

// Explicit so the first screen doesn't depend on expo-router 58 sorting routes by name length.
export const unstable_settings = { anchor: "info" };

const MediaInfoLayout = () => {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen
        name="info"
        options={{
          headerTitle: "Media Menu",
          ...largeHeader
        }}
      />
      <Stack.Screen
        name="editinfo"
        options={{
          headerTitle: "Edit Media",
          ...largeHeader
        }}
      />
    </Stack>
  );
};

export default MediaInfoLayout;
