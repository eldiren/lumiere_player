import { useNavigationSearch } from "@/hooks/useNavigationSearch";
import { useCallback, useEffect, useRef, useState } from "react";
import { View, FlatList, Text, ActivityIndicator } from "react-native";
import MediaListItem from "@/components/MediaListItem";
import { useAppProvider } from "@/components/AppProvider";
import { debounce } from "lodash";
import { useStore } from "@/components/AppStore";

const Search: React.FC = () => {
  const { setPlayerMedia } = useAppProvider();
  const searchOffset = useRef(0);
  const { data: media, searchMedia, loading, finishedResults } = useStore();
  const search = useNavigationSearch({
    searchBarOptions: {
      placeholder: "Search"
    }
  });

  const fetchMedia = () => {
    searchMedia(10, searchOffset.current, search);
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
    <View className="flex flex-1 justify-center bg-neutral-200 dark:bg-neutral-900">
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={media}
        initialNumToRender={10}
        renderItem={({ item }) => (
          <MediaListItem media={item} onMediaPress={() => setPlayerMedia(item)} />
        )}
        ListEmptyComponent={
          <View className="flex flex-1 items-center justify-center">
            {loading ? (
              <ActivityIndicator size="large" color="#f4f4f5" />
            ) : (
              <Text className=" text-2xl text-zinc-800 dark:text-zinc-200">No Media Found</Text>
            )}
          </View>
        }
        ListFooterComponent={() => (
          <View>{loading && <ActivityIndicator size="large" color="#f4f4f5" />}</View>
        )}
        onEndReached={() => {
          if (loading || !search || finishedResults) return;

          searchOffset.current = media.length;
          fetchMedia();
        }}
      />
    </View>
  );
};

export default Search;
