import { useNavigationSearch } from "@/hooks/useNavigationSearch";
import { useEffect, useMemo } from "react";
import { View, FlatList, Text, ActivityIndicator } from "react-native";
import { MediaType } from "@/interfaces/types";
import MediaListItem from "@/components/MediaListItem";
import { useAppProvider } from "@/components/AppProvider";
import { useRemote } from "@/components/RemoteProvider";
import { router, useLocalSearchParams } from "expo-router";
import { useStore } from "@/components/AppStore";
import { colors } from "@/utils";

const Playlist: React.FC = () => {
  const { setPlayerMedia } = useAppProvider();
  const { isRemoteActive, playOnRemote } = useRemote();
  const params = useLocalSearchParams<{ name: string; playlistId: string; mediaType?: string }>();
  const inAlbum = Number(params.mediaType) === MediaType.ALBUM;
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
    <FlatList
      className="flex flex-1 bg-neutral-200 dark:bg-neutral-900"
      contentInsetAdjustmentBehavior="automatic"
      data={filteredMedia}
      initialNumToRender={10}
      renderItem={({ item }) => (
        <MediaListItem
          media={item}
          inAlbum={inAlbum}
          onMediaPress={() => {
            switch (item.mediaType) {
              case MediaType.TRACK:
              case MediaType.VIDEO:
                if (isRemoteActive) playOnRemote(item._id);
                else setPlayerMedia(item, params.playlistId, media);
                break;
              case MediaType.PLAYLIST:
              case MediaType.ALBUM:
              case MediaType.COLLECTION:
                router.push({
                  pathname: "/playlist",
                  params: { name: item.name, playlistId: item._id, mediaType: item.mediaType }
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
  );
};

export default Playlist;
