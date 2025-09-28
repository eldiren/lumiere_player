import { useVideoPlayer, VideoPlayer } from "expo-video";
import { useEvent } from "expo";
import { signal } from "@preact/signals-react";
import { MediaItemType, MediaQueueType } from "@/interfaces/types";
import React, { createContext, ReactNode, useContext, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useNotifications } from "@/hooks/useNotifications";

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
};

const AppContext = createContext<AppContextType | null>(null);

export const volume = signal(0.5);

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [editMedia, setEditMedia] = useState<MediaItemType[]>([]);
  const [activeMedia, setActiveMedia] = useState<MediaItemType | null>(null);
  const [displayedMedia, setDisplayedMedia] = useState<MediaItemType | null>(null);
  const [mediaQueue, setMediaQueue] = useState<MediaQueueType | null>(null);
  const [repeatMode, setRepeatMode] = useState(0);
  const [isOpenNotificationDrawer, setIsOpenNotificationDrawer] = useState(false);
  const notificationManager = useNotifications();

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
    if (mediaQueue?.collectionId !== collectionId) {
      const mIdx = queue.findIndex((m) => m.id === mediaItem.id);
      setMediaQueue({ mediaItems: queue, mediaIdx: mIdx, collectionId });
    } else {
      const mIdx = queue.findIndex((m) => m.id === mediaItem.id);
      setMediaQueue({ ...mediaQueue, mediaIdx: mIdx });
    }

    setActiveMedia(mediaItem);
    setDisplayedMedia(mediaItem);
  };

  const loadPrevMedia = () => {
    if (!mediaQueue) return;
    if (mediaQueue.mediaIdx - 1 > -1)
      setPlayerMedia(
        mediaQueue.mediaItems[mediaQueue.mediaIdx - 1],
        mediaQueue.collectionId,
        mediaQueue.mediaItems
      );
  };

  const loadNextMedia = () => {
    if (!mediaQueue) return;

    if (mediaQueue.mediaIdx + 1 < mediaQueue.mediaItems.length)
      setPlayerMedia(
        mediaQueue.mediaItems[mediaQueue.mediaIdx + 1],
        mediaQueue.collectionId,
        mediaQueue.mediaItems
      );
  };

  const play = () => (isPlaying ? player.pause() : player.play());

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
        notificationManager
      }}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>{children}</GestureHandlerRootView>
    </AppContext.Provider>
  );
};

export const useAppProvider = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error("useAppProvider must be used within an AppProvider");

  return context;
};
