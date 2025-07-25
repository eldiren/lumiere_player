import { AppProvider } from "@/components/AppProvider";
import "../global.css";
import { Stack } from "expo-router";

const MainLayout = () => {
  return (
    <AppProvider>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen
          name="preferences"
          options={{
            presentation: "card",
            gestureEnabled: true,
            gestureDirection: "vertical",
            animationDuration: 400,
            headerShown: false
          }}
        />
        <Stack.Screen
          name="player"
          options={{
            presentation: "card",
            gestureEnabled: true,
            gestureDirection: "vertical",
            animationDuration: 400,
            headerShown: false
          }}
        />
        <Stack.Screen
          name="(mediainfo)"
          options={{
            presentation: "card",
            gestureEnabled: true,
            gestureDirection: "vertical",
            animationDuration: 400,
            headerShown: false
          }}
        />
      </Stack>
    </AppProvider>
  );
};

export default MainLayout;
