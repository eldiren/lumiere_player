import { useNavigationSearch } from "@/hooks/useNavigationSearch";
import { useIndicatorColor } from "@/hooks/useIndicatorColor";
import { useEffect, useMemo } from "react";
import { View, FlatList, Text, ActivityIndicator } from "react-native";
import { IDLibrary, MediaType } from "@/interfaces/types";
import MediaListItem from "@/components/MediaListItem";
import { useAppProvider } from "@/components/AppProvider";
import { useRemote } from "@/components/RemoteProvider";
import { useStore } from "@/components/AppStore";
import { router } from "expo-router";

const MediaList: React.FC = () => {
  const { setPlayerMedia } = useAppProvider();
  const { isRemoteActive, playOnRemote } = useRemote();
  const { data: media, loading, getPlaylistMedia } = useStore();
  const indicatorColor = useIndicatorColor();
  const search = useNavigationSearch({
    searchBarOptions: {
      placeholder: "Search in Media"
    }
  });

  useEffect(() => {
    getPlaylistMedia({
      playlist: {
        id: IDLibrary,
        name: "Library",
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
          onMediaPress={() => {
            switch (item.mediaType) {
              case MediaType.TRACK:
              case MediaType.VIDEO:
                if (isRemoteActive) playOnRemote(item._id);
                else setPlayerMedia(item, IDLibrary, media);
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
        <View>{loading && <ActivityIndicator size="large" color={indicatorColor} />}</View>
      )}
      onEndReached={() => {
        if (loading || !media.length) return;

        getPlaylistMedia({
          playlist: {
            id: IDLibrary,
            name: "Library",
            mediaType: MediaType.PLAYLIST
          },
          limit: 10,
          mediaID: media.slice(-1)[0]._id
        });
      }}
    />
  );
};

export default MediaList;
