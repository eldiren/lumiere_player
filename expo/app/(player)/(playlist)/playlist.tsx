import { useNavigationSearch } from "@/hooks/useNavigationSearch";
import { useEffect, useMemo } from "react";
import { View, FlatList, Text, ActivityIndicator, TouchableOpacity, Alert } from "react-native";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { MediaType, NotificationOperationType, IDTrash } from "@/interfaces/types";
import MediaListItem from "@/components/MediaListItem";
import { useAppProvider } from "@/components/AppProvider";
import { useRemote } from "@/components/RemoteProvider";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useStore } from "@/components/AppStore";
import { colors, objectId } from "@/utils";

const Playlist: React.FC = () => {
  const { setPlayerMedia, setMediaQueue, activeMedia } = useAppProvider();
  const {
    notificationManager: { addNotification }
  } = useAppProvider();
  const { isRemoteActive, playOnRemote } = useRemote();
  const params = useLocalSearchParams<{ name: string; playlistId: string; mediaType?: string }>();
  const inAlbum = Number(params.mediaType) === MediaType.ALBUM;
  const {
    data: media,
    getPlaylistMedia,
    refreshPlaylistMedia,
    restoreMedia,
    emptyTrash,
    loading,
    refreshing,
    syncing
  } = useStore();
  const isTrash = params.playlistId === IDTrash;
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

  // Keep the active play queue in sync with the playlist currently on screen so that
  // auto-advance follows it. When the user switches to a different playlist, the song
  // playing from the previous one is no longer in `media`, so loadNextMedia() falls
  // through to the first song of this playlist. Also keeps the queue fresh as more
  // items page in for the playlist that is already playing.
  useEffect(() => {
    if (!media.length) return;

    setMediaQueue({
      collectionId: params.playlistId,
      mediaItems: media,
      mediaIdx: media.findIndex((m) => m._id === activeMedia?._id)
    });
  }, [media]);

  // Fetch the whole playlist/collection in a single request (mirrors the web cloud_sync button).
  const handleSyncAll = () => {
    getPlaylistMedia({
      playlist: {
        id: params.playlistId,
        name: params.name,
        mediaType: MediaType.PLAYLIST
      },
      limit: 0,
      mediaID: ""
    });
  };

  // Queue a download for every playable, not-yet-downloaded item currently loaded in the playlist.
  const handleDownloadAll = () => {
    media.forEach((item) => {
      if (![MediaType.TRACK, MediaType.VIDEO].includes(item.mediaType)) return;
      if (item.localLocation) return;

      const mediaUri = item.metadata.find((e) => e.name === "location")?.value;
      if (!mediaUri) return;

      addNotification({
        id: objectId(),
        file: null,
        note: `Downloading ${item.name}`,
        operation: NotificationOperationType.Download,
        url: mediaUri,
        extraInfo: {
          id: item._id
        },
        completed: false,
        loaded: 0,
        total: 0,
        failed: false
      });
    });
  };

  const handleEmptyTrash = () => {
    if (!media.length) return;

    Alert.alert("Empty Recently Deleted", "Permanently delete everything in the recycle bin?", [
      { text: "Cancel", style: "cancel" },
      { text: "Empty Trash", style: "destructive", onPress: () => emptyTrash() }
    ]);
  };

  const handleRestore = (id: string, name: string) => {
    Alert.alert("Restore", `Restore "${name}"?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Restore", onPress: () => restoreMedia([id]) }
    ]);
  };

  const filteredMedia = useMemo(() => {
    if (!search) return media;

    return media.filter((m) => m.name.toLowerCase().includes(search.toLowerCase()));
  }, [search, media]);

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () =>
            isTrash ? (
              <TouchableOpacity onPress={handleEmptyTrash} disabled={!media.length}>
                <MaterialIcons name="delete-sweep" size={24} color={colors.iconsZinc500} />
              </TouchableOpacity>
            ) : (
              <View className="flex flex-row items-center gap-4">
                {syncing ? (
                  <ActivityIndicator size="small" color={colors.iconsZinc500} />
                ) : (
                  <TouchableOpacity onPress={handleSyncAll}>
                    <MaterialIcons name="cloud-sync" size={24} color={colors.iconsZinc500} />
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={handleDownloadAll}>
                  <MaterialIcons
                    name="download-for-offline"
                    size={24}
                    color={colors.iconsZinc500}
                  />
                </TouchableOpacity>
              </View>
            )
        }}
      />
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
              if (isTrash) {
                handleRestore(item._id, item.name);
                return;
              }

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
    </>
  );
};

export default Playlist;
