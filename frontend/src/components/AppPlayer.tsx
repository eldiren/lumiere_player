import React from "react";
import { styled } from "@mui/material";
import { useMutation } from "@apollo/client";
import { addPlayMutation } from "../graphql";
import useFullScreen from "../utils/useFullScreen";
import { useMediaState, usePlayerState } from "./AppStateContext";
import { Media } from "../interfaces/media";

interface VideoElementProps {
  isFullscreen: boolean | (() => void);
  media: Media;
}

const VideoElement = styled("video", {
  shouldForwardProp: (props) => props !== "isFullscreen",
})<VideoElementProps>(({ media, isFullscreen }) => {
  const kind = media.metadata.find((e: any) => e.name === "kind");
  if (isFullscreen) return { width: "100%", height: "100vh" };
  if (kind?.value === "MPEG-4 video file")
    return { width: "100%", height: "240px" };

  return { width: "0px", height: "0px" };
});

interface ContainerProps {
  style?: any;
}

const AppPlayer: React.FC<ContainerProps> = ({ style }) => {
  const {
    playing,
    setPlaying,
    vol,
    currentPos,
    setCurrentPos,
    setCurrentTime,
    toggleFullscreen,
    togglePlayPostion,
    setTogglePlayPosition,
    setToggleFullscreen,
    duration,
    setDuration,
  } = usePlayerState();
  const { currentMedia, setToggleNextMedia } = useMediaState();

  let videoPlayer = React.useRef<HTMLVideoElement>(null);
  let videoRoot = React.useRef<HTMLDivElement>(null);

  const [addPlay] = useMutation(addPlayMutation);
  const [accumulatedTime, setAccumulatedTime] = React.useState(0);
  const [addedPlay, setAddedPlay] = React.useState(false);
  const [isFullscreen] = useFullScreen(videoRoot);

  const keyCheck = React.useCallback((e) => {
    const videoEle = videoPlayer.current;
    if (e.target.tagName !== "INPUT") {
      switch (e.key) {
        case "ArrowLeft":
          e.preventDefault();
          if (videoEle) videoEle.currentTime = videoEle.currentTime - 5;

          break;
        case "ArrowRight":
          e.preventDefault();
          if (videoEle) videoEle.currentTime = videoEle.currentTime + 5;

          break;
      }
    }
  }, []);

  React.useEffect(() => {
    document.addEventListener("keydown", keyCheck, false);

    return () => {
      document.removeEventListener("keydown", keyCheck, false);
    };
  }, []);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;

    if (videoEle) videoEle.volume = vol;
  }, [vol]);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;
    if (videoEle)
      if (!addedPlay) {
        if (accumulatedTime > 60 || accumulatedTime > videoEle.duration * 0.4) {
          setAddedPlay(true);
          setAccumulatedTime(0);
          addPlay({ variables: { mediaID: currentMedia.id } });
        }
      }
  }, [accumulatedTime]);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;
    if (videoEle) {
      const mediaUri = currentMedia.metadata.find(
        (e: any) => e.name === "location"
      )?.value;

      if (videoEle.src !== encodeURI(mediaUri) && videoEle.src !== mediaUri) {
        setCurrentPos(0);
        setCurrentTime(0);
        setAccumulatedTime(0);
        setAddedPlay(false);
        videoEle.src = mediaUri;
        videoEle.load();
        if (playing) videoEle.play();
      }
    }
  }, [currentMedia]);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;

    if (videoEle) {
      if (videoEle.src) {
        if (!playing) videoEle.pause();
        else {
          if (currentPos) videoEle.currentTime = currentPos * duration;

          videoEle.play();
        }
      } else setPlaying(false);
    }
  }, [playing]);

  const handleEnd = () => {
    setCurrentPos(0);
    setCurrentTime(0);
    setToggleNextMedia(true);
  };

  React.useEffect(() => {
    if (togglePlayPostion) {
      const videoEle = videoPlayer.current;

      if (videoEle) {
        videoEle.currentTime = currentPos * duration;
      }
      setTogglePlayPosition(false);
    }
  }, [togglePlayPostion]);

  React.useEffect(() => {
    if (toggleFullscreen) {
      const videoRootEle = videoRoot.current;

      if (videoRootEle) {
        isFullscreen
          ? document.exitFullscreen()
          : videoRootEle.requestFullscreen();
      }
      setToggleFullscreen(false);
    }
  }, [toggleFullscreen]);

  return (
    <div ref={videoRoot}>
      <div style={style}>
        <VideoElement
          isFullscreen={isFullscreen}
          media={currentMedia}
          playsInline
          ref={videoPlayer}
          onLoadedData={(e) => {
            setDuration(e.currentTarget.duration);
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
            setCurrentPos(e.currentTarget.currentTime / duration);
            setAccumulatedTime(accumulatedTime + 0.2);
          }}
          onEnded={handleEnd}
        />
      </div>
    </div>
  );
};

export default AppPlayer;
