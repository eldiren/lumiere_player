import { MMKV } from "react-native-mmkv";
import { useVideoPlayer, VideoPlayer } from "expo-video";
import { useEvent } from "expo";

import axios from "axios";
import { signal } from "@preact/signals-react";
import { MediaItemType, UserType } from "@/interfaces/types";
import React, { createContext, ReactNode, useContext, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";

type AppContextType = {
  signIn: (email: string, username: string, password: string) => void;
  signUp: (email: string, username: string, password: string, confirmPassword: string) => void;
  activeMedia: MediaItemType | null;
  displayedMedia: MediaItemType | null;
  setPlayerMedia: (mediaItem: MediaItemType) => void;
  isPlaying: boolean;
  player: VideoPlayer;
  play: () => void;
  editMedia: MediaItemType[];
  setEditMedia: (editMedia: MediaItemType[]) => void;
};

const storage = new MMKV({ id: "player-preferences" });

let cookie = storage.getString("cookie");
const AppContext = createContext<AppContextType | null>(null);

export const apiUrl = signal(storage.getString("apiUrl"));
export const storageUrl = signal(storage.getString("storageUrl"));
export const loading = signal(false);
export const volume = signal(0.5);
export const user = signal<UserType | undefined>(
  storage.getString("user") ? JSON.parse(storage.getString("user")!) : undefined
);

const api = axios.create({
  baseURL: `${apiUrl.value}/api/v1/graphql`,
  withCredentials: true
});

api.interceptors.response.use(
  async (response) => {
    const setCookieHeader = response.headers["set-cookie"] || response.headers["Set-Cookie"];
    if (setCookieHeader?.[0]) {
      storage.set("cookie", setCookieHeader[0]);
      cookie = setCookieHeader[0];
    }

    return response;
  },
  (error) => {
    return Promise.reject(error);
  }
);

api.interceptors.request.use(async (config) => {
  if (cookie) config.headers.Cookie = cookie;

  return config;
});

export const fetchGraphQL = async (query: string) => {
  if (!apiUrl.value) return console.error("API URL not set");
  try {
    let results = await api.post(
      `${apiUrl.value}/api/v1/graphql`,
      {
        query
      },
      {
        withCredentials: true,
        headers: {
          "Content-Type": "application/json"
        }
      }
    );

    let res = results.data;

    if (res.errors) {
      console.error("Fetch error: ", res.errors[0].message);
      if (res.errors[0].message === "Not authenticated.") user.value = undefined;
    }

    return res;
  } catch (err) {
    console.error("Fetch error: ", err);
  }
};

export const signIn = async (email: string, username: string, password: string) => {
  try {
    let res = await fetchGraphQL(
      `mutation {
                      auth(authInput: {
                          email: "${email}",
                          username: "${username}",
                          password: "${password}"
                      }) {
                        _id
                        username
                        email
                        profileimg
                        isAdmin
                      }
                    }`
    );

    user.value = res.data.auth;
    storage.set("user", JSON.stringify(res.data.auth));
  } catch (err) {
    console.error("Error signing in:", err);
  }
};

export const signUp = async (
  email: string,
  username: string,
  password: string,
  confirmPassword: string
) => {
  try {
    let res = await fetchGraphQL(
      `mutation {
          register(registerInput: {
              email: "${email}",
              username: "${username}",
              password: "${password}",
              confirmPassword: "${confirmPassword}"
          }) {
            _id
            email
            username
            profileimg
            isAdmin
          }
        }`
    );

    console.log(res.data);
  } catch (err) {
    console.error("Error signing in:", err);
  }
};

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [editMedia, setEditMedia] = useState<MediaItemType[]>([]);
  const [activeMedia, setActiveMedia] = useState<MediaItemType | null>(null);
  const [displayedMedia, setDisplayedMedia] = useState<MediaItemType | null>(null);
  const player = useVideoPlayer(
    {
      uri: `${displayedMedia?.metadata.find((e: any) => e.name === "location")?.value}`,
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

  const setPlayerMedia = (mediaItem: MediaItemType) => {
    setActiveMedia(mediaItem);
    setDisplayedMedia(mediaItem);
  };

  const play = () => (isPlaying ? player.pause() : player.play());

  return (
    <AppContext.Provider
      value={{
        signIn,
        signUp,
        activeMedia,
        displayedMedia,
        setPlayerMedia,
        isPlaying,
        player,
        play,
        editMedia,
        setEditMedia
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
