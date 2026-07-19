import { useVideoPlayer, VideoPlayer } from "expo-video";
import { useEvent, useEventListener } from "expo";
import { signal } from "@preact/signals-react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useNotifications } from "@/hooks/useNotifications";
import Loki from "lokijs";
import { LokiExpoAdapter } from "@/utils/lokiExpoAdapter";
import { localRelPath, localUri, locationExists } from "@/utils";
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
  const [repeatMode, setRepeatMode] = useState(0);
  const [lokidb, setLokidb] = useState<Loki | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [isOpenNotificationDrawer, setIsOpenNotificationDrawer] = useState(false);
  const notificationManager = useNotifications();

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
      setIsOnline(state.isConnected);
    });

    NetInfo.fetch().then((state) => {
      setIsOnline(state.isConnected);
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

  const setPlayerMedia = (
    mediaItem: MediaItemType,
    collectionId: string,
    queue: MediaItemType[]
  ) => {
    // Always refresh the queue with the latest items so pagination and playlist
    // changes are reflected
    const mIdx = queue.findIndex((m) => m._id === mediaItem._id);
    setMediaQueue({ mediaItems: queue, mediaIdx: mIdx, collectionId });

    // Keep playing only if we already were; a fresh selection while paused (or
    // with nothing playing yet) loads the track without starting playback.
    shouldPlayRef.current = isPlaying;
    setActiveMedia(mediaItem);
    setDisplayedMedia(mediaItem);
  };

  const loadNextMedia = () => {
    if (!mediaQueue) return;

    // When the queue has been switched to a new playlist the currently-playing item
    // is no longer present, so findIndex returns -1 and we start from the first song.
    const curIdx = mediaQueue.mediaItems.findIndex((m) => m._id === activeMedia?._id);
    const nextIdx = curIdx + 1;
    if (nextIdx < mediaQueue.mediaItems.length)
      setPlayerMedia(
        mediaQueue.mediaItems[nextIdx],
        mediaQueue.collectionId,
        mediaQueue.mediaItems
      );
  };

  // Swap the single player's source whenever the active track changes.
  useEffect(() => {
    if (!displayedMedia) return;

    // Prefer a local copy, but only if the file is actually on disk in the CURRENT
    // container. A stored path is resolved fresh against `Paths.document`, so it
    // survives the container-UUID rotation that used to strand downloads. If nothing is
    // flagged, fall back to the file the download WOULD have produced — that covers a
    // track present in the Files folder (manually added or downloaded-but-unflagged).
    // Anything missing falls through to the remote URL instead of failing silently.
    const remote = displayedMedia.metadata.find((e: any) => e.name === "location")?.value;
    const stored =
      displayedMedia.localLocation || (remote ? localRelPath(remote, displayedMedia._id) : null);
    const location = stored && locationExists(stored) ? localUri(stored) : remote;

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
        metadata: {
          title: displayedMedia.name,
          artist: displayedMedia.metadata.find((e: any) => e.name === "artist")?.value,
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
    loadNextMedia();
    shouldPlayRef.current = true;
  });

  const loadPrevMedia = () => {
    if (!mediaQueue) return;

    const curIdx = mediaQueue.mediaItems.findIndex((m) => m._id === activeMedia?._id);
    if (curIdx - 1 > -1)
      setPlayerMedia(
        mediaQueue.mediaItems[curIdx - 1],
        mediaQueue.collectionId,
        mediaQueue.mediaItems
      );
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
