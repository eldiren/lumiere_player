import { largeHeader } from "@/utils";
import { Stack } from "expo-router";
import { useColorScheme } from "react-native";

const MediaLayout = () => {
  const scheme = useColorScheme();

  return (
    <Stack>
      <Stack.Screen
        name="media"
        options={{
          headerTitle: "Media",
          ...largeHeader
        }}
      />
    </Stack>
  );
};

export default MediaLayout;
