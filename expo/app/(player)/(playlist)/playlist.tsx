import { useNavigationSearch } from "@/hooks/useNavigationSearch";
import { useIndicatorColor } from "@/hooks/useIndicatorColor";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  FlatList,
  Text,
  ActivityIndicator,
  TouchableOpacity,
  Alert,
  RefreshControl,
  useColorScheme
} from "react-native";
import MaterialIcons from "@react-native-vector-icons/material-icons";
import { MediaType, MediaItemType, NotificationOperationType, IDTrash } from "@/interfaces/types";
import MediaListItem from "@/components/MediaListItem";
import { useAppProvider } from "@/components/AppProvider";
import { useRemote } from "@/components/RemoteProvider";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useStore } from "@/components/AppStore";
import { colors, objectId } from "@/utils";

// Rows are a fixed single-line height. A constant fallback keeps getItemLayout defined from the very
// first render (measured value refines it) so the list always knows its full content height — without
// it, scrollToOffset/scrollToIndex get clamped to the handful of initially-rendered rows.
const ROW_HEIGHT = 74;

const Playlist: React.FC = () => {
  const { setPlayerMedia, setMediaQueue, activeMedia } = useAppProvider();
  const {
    notificationManager: { addNotification }
  } = useAppProvider();
  const { isRemoteActive, playOnRemote } = useRemote();
  const scheme = useColorScheme();
  const indicatorColor = useIndicatorColor();
  const params = useLocalSearchParams<{
    name: string;
    playlistId: string;
    mediaType?: string;
    revealID?: string;
  }>();
  // The server derives a collection's row order from its type — a playlist/collection sorts by
  // its stored fractional-index keys, an album by its disk/track tags — so every request has to
  // carry the real mediaType. Navigation that doesn't pass one (the playlists list, the trash)
  // is always a plain playlist.
  const playlistMediaType = params.mediaType ? Number(params.mediaType) : MediaType.PLAYLIST;
  const inAlbum = playlistMediaType === MediaType.ALBUM;
  const flatListRef = useRef<FlatList<MediaItemType>>(null);
  const [highlightId, setHighlightId] = useState("");
  // Index to reveal. Set once the target's collection has loaded; drives the FlatList's
  // initialScrollIndex (via a key-remount) so the list mounts already scrolled to the item.
  const [revealIndex, setRevealIndex] = useState<number | null>(null);
  // Guards the one-shot reveal so paging / re-renders don't re-trigger it.
  const revealedRef = useRef(false);
  // Measured from the first row. Rows are a fixed single-line height, so feeding getItemLayout
  // lets scrollToIndex jump straight to any (even far-off-screen) item instead of stalling.
  const [itemHeight, setItemHeight] = useState(0);
  // Ref mirror of itemHeight so the reveal's retry loop can read the latest value without a stale
  // closure, and gate the scroll until the row height is known (getItemLayout is in place).
  const itemHeightRef = useRef(0);
  const {
    data: media,
    getPlaylistMedia,
    refreshPlaylistMedia,
    restoreMedia,
    emptyTrash,
    isMediaInPlaylist,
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
    // If the reveal target is already cached in this collection's item list, skip the full sync and
    // just resolve/page normally — we can jump straight to it. Otherwise ("Show in Collection" on an
    // item not yet loaded) full-sync the whole list (limit 0) so the target row is guaranteed present
    // before we scroll to it below. Normal navigation pages in 10 at a time.
    const cached = !!params.revealID && isMediaInPlaylist(params.playlistId, params.revealID);

    getPlaylistMedia({
      playlist: {
        id: params.playlistId,
        name: params.name,
        mediaType: playlistMediaType
      },
      limit: params.revealID && !cached ? 0 : 10,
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
        mediaType: playlistMediaType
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

  // Once the target item's collection has *fully finished* loading, scroll to it and briefly
  // highlight the row. Runs once per screen (revealedRef) so it doesn't fight the user's own
  // scrolling. We wait for both syncing (full sync) and loading (paging) to clear so we never
  // scroll against a partially-populated list.
  useEffect(() => {
    if (!params.revealID || revealedRef.current || syncing || loading) return;

    const idx = filteredMedia.findIndex((m) => m._id === params.revealID);
    if (idx < 0) return;

    revealedRef.current = true;
    setHighlightId(params.revealID);
    setTimeout(() => setHighlightId(""), 2500);

    // Position via initialScrollIndex (a mount-time scroll): setting revealIndex changes the
    // FlatList key, remounting it already scrolled to the row. NOTE: on iOS this is currently not
    // reliable — the screen's native header (large title + pinned search bar, headerTransparent)
    // lets UIKit own the scroll offset and overrides programmatic positioning. The row is still
    // highlighted; see collection-implemented.md for the full investigation.
    setRevealIndex(idx);
  }, [filteredMedia, syncing, loading, params.revealID]);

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
        key={revealIndex != null ? `reveal-${revealIndex}` : "list"}
        ref={flatListRef}
        className="flex flex-1 bg-neutral-200 dark:bg-neutral-900"
        contentInsetAdjustmentBehavior="automatic"
        data={filteredMedia}
        initialNumToRender={10}
        initialScrollIndex={revealIndex ?? undefined}
        getItemLayout={(_data, index) => {
          const h = itemHeight || ROW_HEIGHT;
          return { length: h, offset: h * index, index };
        }}
        onScrollToIndexFailed={(info) => {
          // Height not measured yet — jump to an estimated offset, then retry.
          flatListRef.current?.scrollToOffset({
            offset: (itemHeight || info.averageItemLength) * info.index,
            animated: false
          });
          setTimeout(() => {
            flatListRef.current?.scrollToIndex({
              index: info.index,
              animated: true,
              viewPosition: 0.5
            });
          }, 300);
        }}
        renderItem={({ item, index }) => (
          <View
            onLayout={
              index === 0
                ? (e) => {
                    const h = e.nativeEvent.layout.height;
                    itemHeightRef.current = itemHeightRef.current || h;
                    setItemHeight((prev) => prev || h);
                  }
                : undefined
            }>
            <MediaListItem
              media={item}
              inAlbum={inAlbum}
              highlighted={item._id === highlightId}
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
          </View>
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
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            // The default indicator is near-black, which disappears against the dark background.
            tintColor={indicatorColor}
            colors={[indicatorColor]}
            progressBackgroundColor={
              scheme === "dark"
                ? colors.refreshBackgroundDarkNeutral900
                : colors.refreshBackgroundLightNeutral200
            }
            onRefresh={() => {
              refreshPlaylistMedia({
                playlist: {
                  id: params.playlistId,
                  name: params.name,
                  mediaType: playlistMediaType
                },
                limit: 10,
                mediaID: ""
              });
            }}
          />
        }
        onEndReached={() => {
          if (loading || !media.length || refreshing) return;

          getPlaylistMedia({
            playlist: {
              id: params.playlistId,
              name: params.name,
              mediaType: playlistMediaType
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
