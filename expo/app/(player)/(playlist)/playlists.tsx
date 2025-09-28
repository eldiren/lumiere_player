import { useNavigationSearch } from "@/hooks/useNavigationSearch";
import { useEffect, useMemo } from "react";
import { View, FlatList, Text, ActivityIndicator } from "react-native";
import PlaylistListItem from "@/components/PlaylistListItem";
import { router } from "expo-router";
import { useStore } from "@/components/AppStore";
import { MediaType } from "@/interfaces/types";
import { colors } from "@/utils";

const Playlists: React.FC = () => {
  const { data: playlists, getMediaByType, loading } = useStore();
  const search = useNavigationSearch({
    searchBarOptions: {
      placeholder: "Search in Playlists"
    }
  });

  useEffect(() => {
    getMediaByType([MediaType.PLAYLIST], 0, 0);
  }, []);

  const filteredPlaylists = useMemo(() => {
    if (!search) return playlists;

    return playlists.filter((plist) => plist.name.toLowerCase().includes(search.toLowerCase()));
  }, [search, playlists]);

  return (
    <View className="flex flex-1 justify-center bg-neutral-200 dark:bg-neutral-900">
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={filteredPlaylists}
        initialNumToRender={10}
        renderItem={({ item }) => (
          <PlaylistListItem
            playlist={item}
            onPlaylistPress={() => {
              router.push({
                pathname: "/playlist",
                params: { name: item.name, playlistId: item.id }
              });
            }}
          />
        )}
        ListEmptyComponent={
          <View className="flex flex-1 items-center justify-center">
            {loading ? (
              <ActivityIndicator size="large" color={colors.activityIndicatorZinc100} />
            ) : (
              <Text className="text-2xl text-zinc-800 dark:text-zinc-200">No Playlists Found</Text>
            )}
          </View>
        }
      />
    </View>
  );
};

export default Playlists;
