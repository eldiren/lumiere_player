import "@/global.css";
import { AppProvider } from "@/components/AppProvider";
import { RemoteProvider } from "@/components/RemoteProvider";
import { Stack } from "expo-router";
import Toast from "react-native-toast-message";
import { useAuthStore } from "@/hooks/useAuthStore";

const LayoutStacks = () => {
  const { user } = useAuthStore();

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="(player)" />
      </Stack.Protected>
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
  );
};

const MainLayout = () => {
  return (
    <AppProvider>
      <RemoteProvider>
        <LayoutStacks />
        <Toast />
      </RemoteProvider>
    </AppProvider>
  );
};

export default MainLayout;
