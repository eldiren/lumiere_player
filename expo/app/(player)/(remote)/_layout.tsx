import { largeHeader } from "@/utils";
import { Stack } from "expo-router";

const RemoteLayout = () => {
  return (
    <Stack>
      <Stack.Screen
        name="remote"
        options={{
          title: "Remote Play",
          ...largeHeader
        }}
      />
    </Stack>
  );
};

export default RemoteLayout;
