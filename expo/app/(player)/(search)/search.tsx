import { useNavigationSearch } from "@/hooks/useNavigationSearch";
import { useIndicatorColor } from "@/hooks/useIndicatorColor";
import { useCallback, useEffect, useRef } from "react";
import { View, FlatList, Text, ActivityIndicator } from "react-native";
import MediaListItem from "@/components/MediaListItem";
import { useAppProvider } from "@/components/AppProvider";
import { useRemote } from "@/components/RemoteProvider";
import { debounce } from "lodash";
import { useStore } from "@/components/AppStore";
import { MediaType } from "@/interfaces/types";
import { router } from "expo-router";

const Search: React.FC = () => {
  const { setPlayerMedia } = useAppProvider();
  const { isRemoteActive, playOnRemote } = useRemote();
  const searchOffset = useRef(0);
  const { data: media, searchMedia, loading, finishedResults } = useStore();
  const indicatorColor = useIndicatorColor();
  const search = useNavigationSearch({
    searchBarOptions: {
      placeholder: "Search"
    }
  });

  const fetchMedia = () => {
    searchMedia({ limit: 10, offset: searchOffset.current, query: search });
  };

  const debouncedFetchMedia = useCallback(debounce(fetchMedia, 1500), [search]);

  useEffect(() => {
    searchOffset.current = 0;
    debouncedFetchMedia();
  }, [search]);

  useEffect(() => {
    return () => {
      debouncedFetchMedia.cancel();
    };
  }, [debouncedFetchMedia]);

  return (
    <FlatList
      className="flex flex-1 bg-neutral-200 dark:bg-neutral-900"
      contentInsetAdjustmentBehavior="automatic"
      data={media}
      initialNumToRender={10}
      renderItem={({ item }) => (
        <MediaListItem
          media={item}
          onMediaPress={() => {
            switch (item.mediaType) {
              case MediaType.TRACK:
              case MediaType.VIDEO:
                if (isRemoteActive) playOnRemote(item._id);
                else setPlayerMedia(item, "", media);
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
        if (loading || !search || finishedResults) return;

        searchOffset.current = media.length;
        fetchMedia();
      }}
    />
  );
};

export default Search;
