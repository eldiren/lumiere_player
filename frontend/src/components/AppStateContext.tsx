import React, { useContext } from "react";
import * as mmb from "music-metadata-browser";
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

export function usePlayerState() {
  return useContext(PlayerStateContext);
}

export function useMediaState() {
  return useContext(MediaStateContext);
}

function convertBase64ToBlob(base64data: string, contentType: string) {
  // Decode Base64 string
  const decodedData = window.atob(base64data);

  // Create UNIT8ARRAY of size same as row data length
  const uInt8Array = new Uint8Array(decodedData.length);

  // Insert all character code into uInt8Array
  for (let i = 0; i < decodedData.length; ++i) {
    uInt8Array[i] = decodedData.charCodeAt(i);
  }

  // Return BLOB image after conversion
  return new Blob([uInt8Array], { type: contentType });
}

export function AppStateProvider({ children }: any) {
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

  const [getMedia, { data, refetch }] = useLazyQuery<GetMediaQueryData>(getMediaQuery);

  const getMediaItem = (mediaID: string) => {
    if (data && refetch) refetch({ mediaID });
    else getMedia({ variables: { mediaID } });
  };

  React.useEffect(() => {
    if (data)
      setCurrentMedia(data.getMedia);

  }, [data]);

  if (typeof window.require !== "undefined") {
    const { ipcRenderer } = window.require("electron");

    ipcRenderer.on(
      "open-file",
      (
        event: any,
        data: { name: string; data: string; contentType: string }
      ) => {
        let uMedia: Media;

        if (data.name.endsWith("mp3") || data.name.endsWith("mp4")) {
          const datablob = convertBase64ToBlob(data.data, data.contentType);
          mmb.parseBlob(datablob).then((metadata) => {
            uMedia = {
              id: data.name,
              name: metadata.common.title ? metadata.common.title : "",
              parents: [],
              tags: [],
              metadata: [],
              mediaType: ((): number => {
                if (data.name.endsWith("mp4")) return 1;
                if (data.name.endsWith("mp3")) return 0;
                return 0;
              })(),
              rating: metadata.common.rating
                ? metadata.common.rating[0].rating * 100
                : 0,
              dateAdded: new Date(),
              dateModified: new Date(),
              bookmarks: [],
              smart: false,
              smartQuery: "",
            };

            if (metadata.format.duration)
              uMedia.metadata.push({
                name: "totalTime",
                value: Math.floor(metadata.format.duration * 1000),
              });
            if (metadata.format.bitrate)
              uMedia.metadata.push({
                name: "bitrate",
                value: Math.floor(metadata.format.bitrate / 1000),
              });
            if (metadata.format.sampleRate)
              uMedia.metadata.push({
                name: "sampleRate",
                value: metadata.format.sampleRate,
              });
            if (metadata.common.artist)
              uMedia.metadata.push({
                name: "artist",
                value: metadata.common.artist,
              });
            if (metadata.common.album)
              uMedia.metadata.push({
                name: "albumArtist",
                value: metadata.common.albumartist,
              });
            if (metadata.common.album)
              uMedia.metadata.push({
                name: "album",
                value: metadata.common.album,
              });
            if (metadata.common.genre)
              uMedia.metadata.push({
                name: "genre",
                value: metadata.common.genre[0],
              });
            if (metadata.common.year)
              uMedia.metadata.push({
                name: "year",
                value: metadata.common.year,
              });
            if (metadata.common.track.no)
              uMedia.metadata.push({
                name: "mediaNumber",
                value: metadata.common.track.no,
              });
            if (metadata.common.track.of)
              uMedia.metadata.push({
                name: "mediaCount",
                value: metadata.common.track.of,
              });
            if (metadata.common.title)
              uMedia.metadata.push({
                name: "name",
                value: metadata.common.title,
              });
            if (metadata.common.picture)
              uMedia.metadata.push({
                name: "artworkCount",
                value: metadata.common.picture.length,
              });
            uMedia.metadata.push({
              name: "mediatype",
              value: data.contentType,
            });
            uMedia.metadata.push({
              name: "size",
              value: datablob.size,
            });
            uMedia.metadata.push({
              name: "location",
              value: data.name,
            });
            uMedia.metadata.push({
              name: "kind",
              value: ((): string => {
                if (data.name.endsWith("mp4")) return "MPEG-4 video file";
                if (data.name.endsWith("mp3")) return "MPEG audio file";
                return "";
              })(),
            });

            setCurrentMedia(uMedia);
          });
        }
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
