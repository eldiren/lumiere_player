import { largeHeader } from "@/utils";
import { Stack } from "expo-router";

const SearchLayout = () => {
  return (
    <Stack>
      <Stack.Screen
        name="search"
        options={{
          title: "Search",
          ...largeHeader
        }}
      />
    </Stack>
  );
};

export default SearchLayout;
