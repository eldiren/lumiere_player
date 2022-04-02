import React, { useContext } from "react";
import { emptyMedia, GetMediaQueryData, Media } from "../interfaces/media";
import { getMediaQuery } from "../graphql";
import { useLazyQuery } from "@apollo/client";

const PlayerStateContext = React.createContext({
  playing: false,
  setPlaying: (p: boolean) => {},
  vol: 0,
  setVol: (v: number) => {},
  currentTime: 0,
  setCurrentTime: (c: number) => {},
  currentPos: 0,
  setCurrentPos: (c: number) => {},
  toggleFullscreen: false,
  setToggleFullscreen: (f: boolean) => {},
  duration: 0,
  setDuration: (d: number) => {},
  togglePlayPostion: false,
  setTogglePlayPosition: (t: boolean) => {},
});

const MediaStateContext = React.createContext({
  currentMedia: emptyMedia,
  setCurrentMedia: (m: Media) => {},
  togglePrevMedia: false,
  setTogglePrevMedia: (t: boolean) => {},
  toggleNextMedia: false,
  setToggleNextMedia: (t: boolean) => {},
  getMedia: (i: string) => {},
});

export const usePlayerState = () => {
  return useContext(PlayerStateContext);
};

export const useMediaState = () => {
  return useContext(MediaStateContext);
};

export const AppStateProvider = ({ children }: any) => {
  const [currentMedia, setCurrentMedia] = React.useState(emptyMedia);
  const [togglePrevMedia, setTogglePrevMedia] = React.useState(false);
  const [toggleNextMedia, setToggleNextMedia] = React.useState(false);
  const [togglePlayPostion, setTogglePlayPosition] = React.useState(false);
  const [playing, setPlaying] = React.useState(false);
  const [vol, setVol] = React.useState(0.3);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [currentPos, setCurrentPos] = React.useState(0);
  const [toggleFullscreen, setToggleFullscreen] = React.useState(false);
  const [duration, setDuration] = React.useState(0);

  const [getMedia, { data, refetch }] =
    useLazyQuery<GetMediaQueryData>(getMediaQuery);

  const getMediaItem = (mediaID: string) => {
    if (data && refetch) refetch({ mediaID });
    else getMedia({ variables: { mediaID } });
  };


  React.useEffect(() => {
    if (data) setCurrentMedia(data.getMedia);
  }, [data]);

  if (typeof window.require !== "undefined") {
    const { ipcRenderer } = window.require("electron");

    ipcRenderer.on(
      "open-file",
      (
        _event: any,
        data: Media
      ) => {
        setCurrentMedia(data)
      }
    );
  }

  React.useEffect(() => {
    setTogglePrevMedia(false);
    setToggleNextMedia(false);
  }, [currentMedia]);

  return (
    <MediaStateContext.Provider
      value={{
        currentMedia,
        setCurrentMedia,
        togglePrevMedia,
        setTogglePrevMedia,
        toggleNextMedia,
        setToggleNextMedia,
        getMedia: getMediaItem,
      }}
    >
      <PlayerStateContext.Provider
        value={{
          playing,
          setPlaying,
          vol,
          setVol,
          currentTime,
          setCurrentTime,
          currentPos,
          setCurrentPos,
          toggleFullscreen,
          setToggleFullscreen,
          duration,
          setDuration,
          togglePlayPostion,
          setTogglePlayPosition,
        }}
      >
        {children}
      </PlayerStateContext.Provider>
    </MediaStateContext.Provider>
  );
}
