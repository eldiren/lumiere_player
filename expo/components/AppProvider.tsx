import { useVideoPlayer, VideoPlayer } from "expo-video";
import { useEvent } from "expo";
import { signal } from "@preact/signals-react";
import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState
} from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useNotifications } from "@/hooks/useNotifications";
import Loki from "lokijs";
import { LokiExpoAdapter } from "@/utils/lokiExpoAdapter";
import colors from "@/utils/tokens";
import { ActivityIndicator } from "react-native";
import NetInfo from "@react-native-community/netinfo";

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

  const player = useVideoPlayer(
    {
      uri: `${displayedMedia?.localLocation || displayedMedia?.metadata.find((e: any) => e.name === "location")?.value}`,
      metadata: {
        title: displayedMedia?.name,
        artist: displayedMedia?.metadata.find((e: any) => e.name === "artist")?.value,
        artwork: displayedMedia?.artwork.length ? displayedMedia?.artwork[0] : ""
      }
    },
    (player) => {
      player.staysActiveInBackground = true;
      player.showNowPlayingNotification = true;
      player.timeUpdateEventInterval = 1;
      player.volume = volume.value;
    }
  );

  const { isPlaying } = useEvent(player, "playingChange", {
    isPlaying: player.playing
  });

  const setPlayerMedia = (
    mediaItem: MediaItemType,
    collectionId: string,
    queue: MediaItemType[]
  ) => {
    // Always refresh the queue with the latest items so pagination and playlist
    // changes are reflected
    const mIdx = queue.findIndex((m) => m._id === mediaItem._id);
    setMediaQueue({ mediaItems: queue, mediaIdx: mIdx, collectionId });

    setActiveMedia(mediaItem);
    setDisplayedMedia(mediaItem);
  };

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

  const play = () => (isPlaying ? player.pause() : player.play());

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
