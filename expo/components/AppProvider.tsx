import { useVideoPlayer, VideoPlayer } from "expo-video";
import { useEvent, useEventListener } from "expo";
import { signal } from "@preact/signals-react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useNotifications } from "@/hooks/useNotifications";
import Loki from "lokijs";
import { LokiExpoAdapter } from "@/utils/lokiExpoAdapter";
import { resolveLocalMedia, setStoragePrefix, storageAuthHeaders } from "@/utils";
import { useFetchGraphQL } from "@/hooks/useFetchGraphQL";
import { storagePrefixQuery } from "@/gql";
import colors from "@/utils/tokens";
import { ActivityIndicator } from "react-native";
import NetInfo from "@react-native-community/netinfo";

import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState
} from "react";

import {
  IDAlbums,
  IDLibrary,
  IDQuickPlay,
  IDTrash,
  MediaItemType,
  MediaQueueType
} from "@/interfaces/types";

type AppContextType = {
  activeMedia: MediaItemType | null;
  displayedMedia: MediaItemType | null;
  mediaQueue: MediaQueueType | null;
  setMediaQueue: (queue: MediaQueueType) => void;
  setPlayerMedia: (mediaItem: MediaItemType, collectionId: string, queue: MediaItemType[]) => void;
  isPlaying: boolean;
  player: VideoPlayer;
  play: () => void;
  editMedia: MediaItemType[];
  setEditMedia: (editMedia: MediaItemType[]) => void;
  loadPrevMedia: () => void;
  loadNextMedia: () => void;
  repeatMode: number;
  setRepeatMode: (repeatMode: number) => void;
  shuffle: boolean;
  toggleShuffle: () => void;
  isOpenNotificationDrawer: boolean;
  setIsOpenNotificationDrawer: (open: boolean) => void;
  notificationManager: ReturnType<typeof useNotifications>;
  lokidb: Loki | null;
  isOnline: boolean;
  clearDatabase: () => void;
};

const AppContext = createContext<AppContextType | null>(null);

export const volume = signal(0.5);

const defaultPlaylists = [
  {
    _id: IDLibrary,
    name: "Library",
    items: []
  },
  {
    _id: IDAlbums,
    name: "Albums",
    items: []
  },
  {
    _id: IDQuickPlay,
    name: "Quick Play",
    items: []
  },
  {
    _id: IDTrash,
    name: "Recently Deleted",
    items: []
  }
];

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [editMedia, setEditMedia] = useState<MediaItemType[]>([]);
  const [activeMedia, setActiveMedia] = useState<MediaItemType | null>(null);
  const [displayedMedia, setDisplayedMedia] = useState<MediaItemType | null>(null);
  const [mediaQueue, setMediaQueue] = useState<MediaQueueType | null>(null);
  // repeatMode: 0 = off, 1 = repeat the whole queue, 2 = repeat the current track.
  const [repeatMode, setRepeatMode] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [lokidb, setLokidb] = useState<Loki | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [isOpenNotificationDrawer, setIsOpenNotificationDrawer] = useState(false);
  const notificationManager = useNotifications();
  const { apiUrl, fetchGraphQL } = useFetchGraphQL();

  // Learn which bucket the API serves media from, so downloads map remote URLs to the
  // right local paths. Failures (offline, older API) keep the cached value.
  useEffect(() => {
    if (!isOnline || !apiUrl) return;
    fetchGraphQL<{ storagePrefix: string }, undefined>(storagePrefixQuery)
      .then((res) => {
        if (res?.storagePrefix) setStoragePrefix(res.storagePrefix);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, apiUrl]);

  useEffect(() => {
    const db = new Loki("db.json", {
      autosave: true,
      autosaveInterval: 5000,
      adapter: new LokiExpoAdapter()
    });

    db.loadDatabase({}, (err) => {
      if (err) {
        console.log(err);
      } else {
        if (db.getCollection("media") === null) db.addCollection("media", { unique: ["_id"] });
        if (db.getCollection("local") === null) db.addCollection("local", { unique: ["_id"] });
        if (db.getCollection("mutations") === null)
          db.addCollection("mutations", { unique: ["_id"] });
        if (db.getCollection("users") === null) db.addCollection("users", { unique: ["_id"] });
        if (db.getCollection("playlists") === null) {
          let pLists = db.addCollection("playlists");
          pLists.insert(defaultPlaylists.map((p) => ({ ...p, items: [] })));
        }

        setLokidb(db);
      }
    });

    const unsubscribe = NetInfo.addEventListener((state) => {
      // `null` means NetInfo hasn't determined it yet; treat that as offline, as before.
      setIsOnline(state.isConnected === true);
    });

    NetInfo.fetch().then((state) => {
      // `null` means NetInfo hasn't determined it yet; treat that as offline, as before.
      setIsOnline(state.isConnected === true);
    });

    return () => unsubscribe();
  }, []);

  // A single, persistent player instance. Recreating the player on every track
  // change (by keying `useVideoPlayer` on the source) left the previous native
  // player playing while the new one started, so songs overlapped. Instead we
  // keep one player and swap its source with `player.replaceAsync()`, which stops
  // the current track before loading the next one.
  const player = useVideoPlayer(null, (player) => {
    player.staysActiveInBackground = true;
    player.showNowPlayingNotification = true;
    player.timeUpdateEventInterval = 1;
    player.volume = volume.value;
  });

  const { isPlaying } = useEvent(player, "playingChange", {
    isPlaying: player.playing
  });

  // Whether playback should be running once the next source is ready.
  // `replaceAsync` pauses the player while it loads the asset, so we can't read
  // the live playing state to decide whether to resume — we track the intent
  // explicitly. Selecting a track preserves the current play/pause state (so it
  // only auto-plays if something was already playing); the play/pause toggle and
  // end-of-track auto-advance update it.
  const shouldPlayRef = useRef(false);

  // The randomized play order (media ids) walked while `shuffle` is on. Kept in a
  // ref because next/prev read it synchronously and it must not trigger renders.
  const shuffleOrderRef = useRef<string[]>([]);

  // Fisher-Yates shuffle of a queue's ids, keeping the current track first so
  // enabling shuffle mid-playback doesn't jump away from what's playing.
  const buildShuffleOrder = (items: MediaItemType[], currentId?: string) => {
    const ids = items.map((m) => m._id).filter((id) => id !== currentId);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return currentId ? [currentId, ...ids] : ids;
  };

  const setPlayerMedia = (
    mediaItem: MediaItemType,
    collectionId: string,
    queue: MediaItemType[]
  ) => {
    // Always refresh the queue with the latest items so pagination and playlist
    // changes are reflected
    const mIdx = queue.findIndex((m) => m._id === mediaItem._id);

    // Refresh the shuffle order only when the queue itself changes (new playlist,
    // or items added/removed) — not on every track advance, which passes the same
    // queue back through here and must keep the existing shuffle order intact.
    if (shuffle) {
      const order = shuffleOrderRef.current;
      const sameQueue =
        mediaQueue?.collectionId === collectionId &&
        order.length === queue.length &&
        order.includes(mediaItem._id);
      if (!sameQueue) shuffleOrderRef.current = buildShuffleOrder(queue, mediaItem._id);
    }

    setMediaQueue({ mediaItems: queue, mediaIdx: mIdx, collectionId });

    // Keep playing only if we already were; a fresh selection while paused (or
    // with nothing playing yet) loads the track without starting playback.
    shouldPlayRef.current = isPlaying;
    setActiveMedia(mediaItem);
    setDisplayedMedia(mediaItem);
  };

  const toggleShuffle = () => {
    const next = !shuffle;
    setShuffle(next);
    shuffleOrderRef.current =
      next && mediaQueue ? buildShuffleOrder(mediaQueue.mediaItems, activeMedia?._id) : [];
  };

  const loadNextMedia = () => {
    if (!mediaQueue) return;
    const items = mediaQueue.mediaItems;
    if (!items.length) return;

    let nextItem: MediaItemType | undefined;

    if (shuffle && shuffleOrderRef.current.length) {
      const order = shuffleOrderRef.current;
      const pos = order.findIndex((id) => id === activeMedia?._id);
      let nextPos = pos + 1;
      // Wrap to the start only when repeating the whole queue; otherwise stop.
      if (nextPos >= order.length) {
        if (repeatMode === 1) nextPos = 0;
        else return;
      }
      nextItem = items.find((m) => m._id === order[nextPos]);
    } else {
      // When the queue has been switched to a new playlist the currently-playing item
      // is no longer present, so findIndex returns -1 and we start from the first song.
      const curIdx = items.findIndex((m) => m._id === activeMedia?._id);
      let nextIdx = curIdx + 1;
      if (nextIdx >= items.length) {
        if (repeatMode === 1) nextIdx = 0;
        else return;
      }
      nextItem = items[nextIdx];
    }

    if (nextItem) setPlayerMedia(nextItem, mediaQueue.collectionId, items);
  };

  // Swap the single player's source whenever the active track changes.
  useEffect(() => {
    if (!displayedMedia) return;

    // Prefer a local copy, but only if the file is actually on disk in the CURRENT
    // container. `resolveLocalMedia` checks the disk rather than trusting the stored
    // flag — a stored path is resolved fresh against `Paths.document` (surviving the
    // container-UUID rotation that used to strand downloads), and if nothing is flagged
    // it also looks where the download WOULD have put the file, covering a track added
    // by hand through the Files app. It then corrects `localLocation` in Loki to match
    // what it found. Anything missing falls through to the remote URL.
    const remote = displayedMedia.metadata.find((e: any) => e.name === "location")?.value;
    const location =
      resolveLocalMedia(lokidb, displayedMedia._id, displayedMedia.localLocation, remote) || remote;

    // Stop the current track before loading the next. `replaceAsync` keeps the
    // outgoing asset playing while the new one loads in the background, which
    // makes tracks overlap — pausing first guarantees the previous audio stops.
    player.pause();

    // `replaceAsync` loads the asset off the main thread (unlike `replace`, which
    // blocks the UI on iOS). Playback is resumed by the `statusChange` listener
    // once the new source becomes ready to play.
    player
      .replaceAsync({
        uri: `${location}`,
        // A private bucket is served through the API's `/files` route, which needs the
        // session cookie; local files and other hosts get no headers.
        headers: storageAuthHeaders(location),
        metadata: {
          title: displayedMedia.name,
          artist: displayedMedia.metadata.find((e: any) => e.name === "artist")?.value,
          // Car head units (Bluetooth AVRCP / CarPlay / Android Auto) show "No Album
          // Info" without this. `albumTitle` comes from our expo-video patch.
          albumTitle: displayedMedia.metadata.find((e: any) => e.name === "album")?.value,
          artwork: displayedMedia.artwork.length ? displayedMedia.artwork[0] : ""
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedMedia?._id]);

  // Resume playback once the newly-loaded source is ready. `replaceAsync` pauses
  // the player, so this is where the next track actually starts.
  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "readyToPlay" && shouldPlayRef.current) {
      player.play();
    }
  });

  // Advance to the next track when the current one finishes. The player has
  // already paused itself by now, so force the intent to keep playing (otherwise
  // `setPlayerMedia` would read the paused state and stop the auto-advance).
  useEventListener(player, "playToEnd", () => {
    // Repeat-one: replay the same track instead of advancing the queue.
    if (repeatMode === 2) {
      player.replay();
      player.play();
    } else {
      loadNextMedia();
    }
    shouldPlayRef.current = true;
  });

  const loadPrevMedia = () => {
    if (!mediaQueue) return;
    const items = mediaQueue.mediaItems;
    if (!items.length) return;

    let prevItem: MediaItemType | undefined;

    if (shuffle && shuffleOrderRef.current.length) {
      const order = shuffleOrderRef.current;
      const pos = order.findIndex((id) => id === activeMedia?._id);
      let prevPos = pos - 1;
      // Wrap to the end only when repeating the whole queue; otherwise stop.
      if (prevPos < 0) {
        if (repeatMode === 1) prevPos = order.length - 1;
        else return;
      }
      prevItem = items.find((m) => m._id === order[prevPos]);
    } else {
      const curIdx = items.findIndex((m) => m._id === activeMedia?._id);
      let prevIdx = curIdx - 1;
      if (prevIdx < 0) {
        if (repeatMode === 1) prevIdx = items.length - 1;
        else return;
      }
      prevItem = items[prevIdx];
    }

    if (prevItem) setPlayerMedia(prevItem, mediaQueue.collectionId, items);
  };

  const play = () => {
    shouldPlayRef.current = !isPlaying;
    return isPlaying ? player.pause() : player.play();
  };

  const clearDatabase = useCallback(() => {
    if (!lokidb) return;

    ["media", "local", "mutations", "users"].forEach((name) => {
      lokidb.getCollection(name)?.clear();
    });

    const playlists = lokidb.getCollection("playlists");
    if (playlists) {
      playlists.clear();
      playlists.insert(defaultPlaylists.map((p) => ({ ...p, items: [] })));
    }

    lokidb.saveDatabase();
  }, [lokidb]);

  return (
    <AppContext.Provider
      value={{
        mediaQueue,
        setMediaQueue,
        activeMedia,
        displayedMedia,
        setPlayerMedia,
        isPlaying,
        player,
        play,
        editMedia,
        setEditMedia,
        loadPrevMedia,
        loadNextMedia,
        repeatMode,
        setRepeatMode,
        shuffle,
        toggleShuffle,
        isOpenNotificationDrawer,
        setIsOpenNotificationDrawer,
        notificationManager,
        lokidb,
        isOnline,
        clearDatabase
      }}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        {lokidb ? children : <ActivityIndicator size="large" color={colors.iconsZinc500} />}
      </GestureHandlerRootView>
    </AppContext.Provider>
  );
};

export const useAppProvider = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error("useAppProvider must be used within an AppProvider");

  return context;
};
