import { useNavigationSearch } from "@/hooks/useNavigationSearch";
import { useEffect, useMemo } from "react";
import { View, FlatList, Text, ActivityIndicator } from "react-native";
import { MediaType } from "@/interfaces/types";
import MediaListItem from "@/components/MediaListItem";
import { useAppProvider } from "@/components/AppProvider";
import { router, useLocalSearchParams } from "expo-router";
import { useStore } from "@/components/AppStore";
import { colors } from "@/utils";

const Playlist: React.FC = () => {
  const { setPlayerMedia } = useAppProvider();
  const params = useLocalSearchParams<{ name: string; playlistId: string }>();
  const { data: media, getPlaylistMedia, refreshPlaylistMedia, loading, refreshing } = useStore();
  const search = useNavigationSearch({
    searchBarOptions: {
      placeholder: `Search in ${params.name}`
    }
  });

  useEffect(() => {
    getPlaylistMedia({
      playlist: {
        id: params.playlistId,
        name: params.name,
        mediaType: MediaType.PLAYLIST
      },
      limit: 10,
      mediaID: ""
    });
  }, []);

  const filteredMedia = useMemo(() => {
    if (!search) return media;

    return media.filter((m) => m.name.toLowerCase().includes(search.toLowerCase()));
  }, [search, media]);

  return (
    <View className="flex flex-1 justify-center bg-neutral-200 dark:bg-neutral-900">
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={filteredMedia}
        initialNumToRender={10}
        renderItem={({ item }) => (
          <MediaListItem
            media={item}
            onMediaPress={() => {
              switch (item.mediaType) {
                case MediaType.TRACK:
                case MediaType.VIDEO:
                  setPlayerMedia(item, params.playlistId, media);
                  break;
                case MediaType.PLAYLIST:
                case MediaType.ALBUM:
                case MediaType.COLLECTION:
                  router.push({
                    pathname: "/playlist",
                    params: { name: item.name, playlistId: item._id }
                  });
                  break;
              }
            }}
          />
        )}
        ListEmptyComponent={
          <View className="flex flex-1 items-center justify-center">
            {loading ? null : (
              <Text className=" text-2xl text-zinc-800 dark:text-zinc-200">No Media Found</Text>
            )}
          </View>
        }
        ListFooterComponent={() => (
          <View>
            {loading && <ActivityIndicator size="large" color={colors.activityIndicatorZinc100} />}
          </View>
        )}
        refreshing={refreshing}
        onRefresh={() => {
          refreshPlaylistMedia({
            playlist: {
              id: params.playlistId,
              name: params.name,
              mediaType: MediaType.PLAYLIST
            },
            limit: 10,
            mediaID: ""
          });
        }}
        onEndReached={() => {
          if (loading || !media.length || refreshing) return;

          getPlaylistMedia({
            playlist: {
              id: params.playlistId,
              name: params.name,
              mediaType: MediaType.PLAYLIST
            },
            limit: 10,
            mediaID: media.slice(-1)[0]._id
          });
        }}
      />
    </View>
  );
};

export default Playlist;
