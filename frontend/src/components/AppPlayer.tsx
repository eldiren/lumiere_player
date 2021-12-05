import React from "react";

import {
  Slider,
  Button,
  makeStyles,
  useTheme,
  useMediaQuery,
  colors,
  Typography,
} from "@material-ui/core";

import { useMutation } from "@apollo/client";
import { addPlayMutation } from "../graphql";
import useFullScreen from "../utils/useFullScreen";
import {
  Fullscreen,
  Pause,
  PlayCircleFilled,
  SkipNext,
  SkipPrevious,
} from "@material-ui/icons";
import { Media } from "../interfaces/media";

const useStyles = makeStyles({
  mainContainer: {
    width: "100%",
    height: "100%",
  },
  videoElement: (props: any) => {
    const kind = props.media.metadata.find((e: any) => e.name === "kind");
    if (props.isFullscreen) return { width: "100%", height: "100vh" };
    if (kind?.value === "MPEG-4 video file") return { width: "360px" };

    return { width: "0px" };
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
  media: Media;
  onPrev: (v: boolean) => void;
  onNext: (v: boolean) => void;
  style?: any;
}

const AppPlayer: React.FC<ContainerProps> = ({
  media,
  style,
  onPrev,
  onNext,
}) => {
  let videoPlayer = React.useRef<HTMLVideoElement>(null);
  let videoRoot = React.useRef<HTMLDivElement>(null);

  const [addPlay] = useMutation(addPlayMutation);
  const [playing, setPlaying] = React.useState(false);
  const [vol, setVol] = React.useState(0.3);
  const [duration, setDuration] = React.useState(0);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [currentPos, setCurrentPos] = React.useState(0);
  const [accumulatedTime, setAccumulatedTime] = React.useState(0);
  const [isFullscreen] = useFullScreen(videoRoot);

  const theme = useTheme();
  const xsDown = useMediaQuery(theme.breakpoints.down("xs"));

  const classes = useStyles({ isFullscreen, media, xsDown });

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
        addPlay({ variables: { mediaID: media.id } });
        setAccumulatedTime(0);
      }
  }, [accumulatedTime]);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;
    if (videoEle) {
      let mediaRootLoc = process.env.REACT_APP_MEDIA_URL;
      const mediaUri = mediaRootLoc + "media" + media.metadata.find(e => e.name === "location")?.value;

      if (videoEle.src !== mediaUri) {
        setCurrentPos(0);
        setCurrentTime(0);
        setAccumulatedTime(0);
        videoEle.src = mediaUri;
        videoEle.load();
        if (playing) videoEle.play();
      }
    }
  }, [media]);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;

    if (videoEle) {
      if (videoEle.src) {
        if (!playing) videoEle.pause();
        else videoEle.play();
      } else setPlaying(false);
    }
  }, [playing]);

  function handleEnd() {
    setCurrentPos(0);
    setCurrentTime(0);
    onNext(true);
  }

  function setPlayhead(v: number) {
    const videoEle = videoPlayer.current;

    if (videoEle) {
      videoEle.currentTime = v * duration;
    }
  }

  function goFullScreen() {
    const videoRootEle = videoRoot.current;

    if (videoRootEle) {
      isFullscreen
        ? document.exitFullscreen()
        : videoRootEle.requestFullscreen();
    }
  }

  return (
    <div ref={videoRoot}>
      <div className={classes.mainContainer} style={style}>
        <div>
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
        <div>
          <div className={classes.playerCtrlContainer}>
            <div className={classes.vol}>
              <Slider
                min={0}
                max={1}
                step={0.01}
                value={vol}
                onChange={(e, v) => {
                  if (typeof v === "number") setVol(v);
                }}
              />
            </div>
            <div className={classes.timesContainer}>
              <div>
                {new Date(1000 * currentTime).toISOString().substr(11, 8)}
              </div>
              <Typography variant="h6">{media.name}</Typography>
              <div>
                {media.metadata.find((e) => e.name === "totalTime")
                  ? new Date(
                      media.metadata.find((e) => e.name === "totalTime")?.value
                    )
                      .toISOString()
                      .substr(11, 8)
                  : 0}
              </div>
            </div>
            <div className={classes.timeTrack}>
              <Slider
                min={0}
                max={1}
                step={0.01}
                value={currentPos}
                onChange={(e, v) => {
                  if (typeof v === "number") {
                    setPlayhead(v);
                  }
                }}
              />
            </div>
            <div className={classes.playerCtrls}>
              <Button
                startIcon={<SkipPrevious />}
                onClick={() => onPrev(true)}
              ></Button>
              <Button
                startIcon={playing ? <Pause /> : <PlayCircleFilled />}
                onClick={() => {
                  setPlaying(!playing);
                }}
              ></Button>
              <Button
                startIcon={<SkipNext />}
                onClick={() => onNext(true)}
              ></Button>
              <Button
                startIcon={<Fullscreen />}
                onClick={goFullScreen}
              ></Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AppPlayer;
