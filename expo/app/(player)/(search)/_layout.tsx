import { largeHeader } from "@/utils";
import { Stack } from "expo-router";

const SearchLayout = () => {
  return (
    <Stack>
      <Stack.Screen
        name="search"
        options={{
          headerTitle: "Search",
          ...largeHeader
        }}
      />
    </Stack>
  );
};

export default SearchLayout;
