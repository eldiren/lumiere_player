import { useNavigationSearch } from "@/hooks/useNavigationSearch";
import { useIndicatorColor } from "@/hooks/useIndicatorColor";
import { useEffect, useMemo } from "react";
import { View, FlatList, Text, ActivityIndicator, TouchableHighlight } from "react-native";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import PlaylistListItem from "@/components/PlaylistListItem";
import { router } from "expo-router";
import { useStore } from "@/components/AppStore";
import { useAuthStore } from "@/hooks/useAuthStore";
import { IDTrash } from "@/interfaces/types";
import { colors } from "@/utils";

const Playlists: React.FC = () => {
  const { data: playlists, getPlaylists, loading } = useStore();
  const { user } = useAuthStore();
  const indicatorColor = useIndicatorColor();
  const search = useNavigationSearch({
    searchBarOptions: {
      placeholder: "Search in Playlists"
    }
  });

  useEffect(() => {
    getPlaylists();
  }, []);

  const filteredPlaylists = useMemo(() => {
    if (!search) return playlists;

    return playlists.filter((plist) => plist.name.toLowerCase().includes(search.toLowerCase()));
  }, [search, playlists]);

  return (
    <FlatList
      className="flex flex-1 bg-neutral-200 dark:bg-neutral-900"
      contentInsetAdjustmentBehavior="automatic"
      data={filteredPlaylists}
      initialNumToRender={10}
      ListHeaderComponent={
        user?.isAdmin ? (
          <TouchableHighlight
            onPress={() =>
              router.push({
                pathname: "/playlist",
                params: { name: "Recently Deleted", playlistId: IDTrash }
              })
            }>
            <View>
              <View className="flex w-4/5 flex-row items-center gap-2 px-4 py-8">
                <MaterialIcons name="delete" size={16} color={colors.iconsZinc500} />
                <Text className="text-zinc-800 dark:text-zinc-200" numberOfLines={1}>
                  Recently Deleted
                </Text>
              </View>
              <View className="h-1 border-b-2 border-b-zinc-300 dark:border-b-zinc-800" />
            </View>
          </TouchableHighlight>
        ) : undefined
      }
      renderItem={({ item }) => (
        <PlaylistListItem
          playlist={item}
          onPlaylistPress={() => {
            router.push({
              pathname: "/playlist",
              params: { name: item.name, playlistId: item._id }
            });
          }}
        />
      )}
      ListEmptyComponent={
        <View className="flex flex-1 items-center justify-center">
          {loading ? (
            <ActivityIndicator size="large" color={indicatorColor} />
          ) : (
            <Text className="text-2xl text-zinc-800 dark:text-zinc-200">No Playlists Found</Text>
          )}
        </View>
      }
    />
  );
};

export default Playlists;
