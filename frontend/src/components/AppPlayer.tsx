import React from "react";
import { makeStyles } from "@mui/styles";
import { useTheme, useMediaQuery, colors } from "@mui/material";

import { useMutation } from "@apollo/client";
import { addPlayMutation } from "../graphql";
import useFullScreen from "../utils/useFullScreen";
import { useMediaState, usePlayerState } from "./AppStateContext";
import config from "../config";

const useStyles = makeStyles({
  videoElement: (props: any) => {
    const kind = props.currentMedia.metadata.find(
      (e: any) => e.name === "kind"
    );
    if (props.isFullscreen) return { width: "100%", height: "100vh" };
    if (kind?.value === "MPEG-4 video file")
      return { width: "100%", height: "240px" };

    return { width: "0px", height: "0px" };
  },
  playerCtrls: {
    display: "flex",
    gridArea: "ctrls",
    justifyContent: "center",
  },
  playerCtrlContainer: {
    display: "grid",
    gridTemplate: '"vol time" 1fr "vol track" 1fr  "vol ctrls" 1fr / 1fr 3fr',
    backgroundColor: colors.grey[600],
  },
  timesContainer: {
    display: "flex",
    justifyContent: "space-around",
    alignItems: "center",
    gridArea: "time",
  },
  timeTrack: {
    gridArea: "track",
  },
  vol: {
    display: "flex",
    padding: "20px",
    justifyContent: "center",
    alignItems: "center",
    gridArea: "vol",
  },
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
  const [isFullscreen] = useFullScreen(videoRoot);

  const theme = useTheme();
  const xsDown = useMediaQuery(theme.breakpoints.down("xs"));

  const classes = useStyles({ isFullscreen, currentMedia, xsDown });

  const keyCheck = React.useCallback((e) => {
    const videoEle = videoPlayer.current;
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
      if (accumulatedTime > videoEle.duration * 0.6) {
        addPlay({ variables: { mediaID: currentMedia.id } });
        setAccumulatedTime(0);
      }
  }, [accumulatedTime]);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;
    if (videoEle) {
      let mediaRootLoc = config.REACT_APP_MEDIA_URL;
      const mediaUri =
        mediaRootLoc +
        "media" +
        currentMedia.metadata.find((e: any) => e.name === "location")?.value;

      if (videoEle.src !== mediaUri) {
        setCurrentPos(0);
        setCurrentTime(0);
        setAccumulatedTime(0);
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

  function handleEnd() {
    setCurrentPos(0);
    setCurrentTime(0);
    setToggleNextMedia(true);
  }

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
        <video
          className={classes.videoElement}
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
