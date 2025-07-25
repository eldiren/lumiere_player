import { Redirect, Tabs } from "expo-router";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { useColorScheme } from "react-native";
import FloatingPlayer from "@/components/FloatingPlayer";
import { user } from "@/components/AppProvider";

const MainLayout = () => {
  const scheme = useColorScheme();

  if (!user.value) return <Redirect href="/login" />;
  else
    return (
      <>
        <Tabs
          screenOptions={{
            tabBarStyle: {
              backgroundColor: scheme === "light" ? "#E5E5E5" : "#171717"
            }
          }}
        >
          <Tabs.Screen
            name="(media)"
            options={{
              title: "Media",
              headerShown: false,
              tabBarIcon: ({ color, size }) => (
                <MaterialIcons name="music-note" size={size} color={color} />
              )
            }}
          />
          <Tabs.Screen
            name="(playlist)"
            options={{
              title: "Playlist",
              headerShown: false,
              tabBarIcon: ({ color, size }) => (
                <MaterialIcons name="playlist-play" size={size} color={color} />
              )
            }}
          />
          <Tabs.Screen
            name="(search)"
            options={{
              title: "Search",
              headerShown: false,
              tabBarIcon: ({ color, size }) => (
                <MaterialIcons name="search" size={size} color={color} />
              )
            }}
          />
          <Tabs.Screen
            name="(settings)"
            options={{
              title: "Settings",
              headerShown: false,
              tabBarIcon: ({ color, size }) => (
                <MaterialIcons name="settings" size={size} color={color} />
              )
            }}
          />
        </Tabs>
        <FloatingPlayer className="absolute bottom-[86] left-8 right-8" />
      </>
    );
};

export default MainLayout;
