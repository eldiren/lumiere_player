import { Stack } from "expo-router";

const SearchLayout = () => {
  return (
    <Stack>
      <Stack.Screen
        name="search"
        options={{
          headerTitle: "Search",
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

export default SearchLayout;
