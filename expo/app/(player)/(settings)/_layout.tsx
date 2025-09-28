import { largeHeader } from "@/utils";
import { Stack } from "expo-router";

const SettingsLayout = () => {
  return (
    <Stack>
      <Stack.Screen
        name="profile"
        options={{
          headerTitle: "Profile",
          ...largeHeader
        }}
      />
      <Stack.Screen
        name="preferences"
        options={{
          headerTitle: "Preferences",
          ...largeHeader
        }}
      />
    </Stack>
  );
};

export default SettingsLayout;
