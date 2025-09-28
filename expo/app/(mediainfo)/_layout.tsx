import { largeHeader } from "@/utils";
import { Stack } from "expo-router";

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
