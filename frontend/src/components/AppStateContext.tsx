import React, { useContext } from "react";
import { emptyMedia, GetMediaQueryData, Media } from "../interfaces/media";
import { getCollectionsQuery, getMediaQuery } from "../graphql";
import { useQuery } from "urql";
import { v4 as uuid } from "uuid";
import AppNotification from "./AppNotification";
import { NavNotification } from "../interfaces/navnotification";

import {
  GetCollectionsQueryData,
  GetCollectionsQueryVars,
} from "../interfaces/media";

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
  togglePip: false,
  setTogglePip: (f: boolean) => {},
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
  openInfo: false,
  setOpenInfo: (i: boolean) => {},
  editMedia: [emptyMedia],
  setEditMedia: (m: Media[]) => {},
  collections: [emptyMedia],
});

const NavNotificationStateContext = React.createContext({
  navNotifications: [] as JSX.Element[],
  addNavNotification: (n: NavNotification) => {},
  removeNavNotification: (nId: string) => {},
});

export const usePlayerState = () => {
  return useContext(PlayerStateContext);
};

export const useMediaState = () => {
  return useContext(MediaStateContext);
};

export const useNavNotificationState = () => {
  return useContext(NavNotificationStateContext);
};

export const AppStateProvider = ({ children }: any) => {
  const [openInfo, setOpenInfo] = React.useState(false);
  const [editMedia, setEditMedia] = React.useState([emptyMedia]);
  const [currentMedia, setCurrentMedia] = React.useState(emptyMedia);
  const [collections, setCollections] = React.useState([emptyMedia]);
  const [togglePrevMedia, setTogglePrevMedia] = React.useState(false);
  const [toggleNextMedia, setToggleNextMedia] = React.useState(false);
  const [togglePlayPostion, setTogglePlayPosition] = React.useState(false);
  const [playing, setPlaying] = React.useState(false);
  const [vol, setVol] = React.useState(0.3);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [currentPos, setCurrentPos] = React.useState(0);
  const [toggleFullscreen, setToggleFullscreen] = React.useState(false);
  const [togglePip, setTogglePip] = React.useState(false);
  const [duration, setDuration] = React.useState(0);
  const [getMediaID, setGetMediaID] = React.useState("");
  const [navNotifications, setNavNotifications] = React.useState<JSX.Element[]>(
    []
  );

  const [{ data }] = useQuery<GetMediaQueryData>({
    query: getMediaQuery,
    variables: { mediaID: getMediaID },
    pause: getMediaID === "",
  });

  const [{ data: collectionData }] = useQuery<
  GetCollectionsQueryData,
  GetCollectionsQueryVars
>({
  query: getCollectionsQuery,
});

  React.useEffect(() => {
    if (data) setCurrentMedia(data.getMedia);
  }, [data]);

  React.useEffect(() => {
    if (collectionData) setCollections(collectionData.getCollections);
  }, [collectionData]);

  const addNavNotification = (n: NavNotification) => {
    setNavNotifications([
      ...navNotifications,
      <AppNotification
        {...n}
        id={uuid()}
        remove={removeNavNotification}
      />,
    ]);
  };

  const removeNavNotification = (nId: string) => {
    setNavNotifications(navNotifications.filter((n) => n.props.id !== nId));
  };

  if (typeof window.api !== "undefined") {
    const { onOpenFile } = window.api;

    onOpenFile((data) => {
      setCurrentMedia(data);
    });
  }

  React.useEffect(() => {
    setTogglePrevMedia(false);
    setToggleNextMedia(false);
  }, [currentMedia]);

  return (
    <NavNotificationStateContext.Provider
      value={{
        navNotifications,
        addNavNotification,
        removeNavNotification,
      }}
    >
      <MediaStateContext.Provider
        value={{
          currentMedia,
          setCurrentMedia,
          togglePrevMedia,
          setTogglePrevMedia,
          toggleNextMedia,
          setToggleNextMedia,
          getMedia: setGetMediaID,
          openInfo,
          setOpenInfo,
          editMedia,
          setEditMedia,
          collections,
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
            togglePip,
            setTogglePip,
            duration,
            setDuration,
            togglePlayPostion,
            setTogglePlayPosition,
          }}
        >
          {children}
        </PlayerStateContext.Provider>
      </MediaStateContext.Provider>
    </NavNotificationStateContext.Provider>
  );
};
