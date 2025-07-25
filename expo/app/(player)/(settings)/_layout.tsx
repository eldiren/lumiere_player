import { Stack } from "expo-router";

const SettingsLayout = () => {
  return (
    <Stack>
      <Stack.Screen
        name="settings"
        options={{
          headerTitle: "Settings",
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

export default SettingsLayout;
