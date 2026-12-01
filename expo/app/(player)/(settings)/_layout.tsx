import { largeHeader } from "@/utils";
import { Stack } from "expo-router";

// Explicit so the first screen doesn't depend on expo-router 58 sorting routes by name length.
export const unstable_settings = { anchor: "profile" };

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
