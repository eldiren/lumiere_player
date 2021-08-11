import React from "react";
import "./AppPlayer.css";
import { Media } from "../interfaces/media";

import {
  Box,
  Grid,
  Slider,
  Button,
  makeStyles,
  colors,
  Drawer,
  useTheme,
  useMediaQuery,
} from "@material-ui/core";

import { useMutation } from "@apollo/client";
import { addPlayMutation } from "../graphql";
import useFullScreen from "../utils/useFullScreen";
import {
  ExpandLess,
  ExpandMore,
  Fullscreen,
  Pause,
  PlayCircleFilled,
  SkipNext,
  SkipPrevious,
} from "@material-ui/icons";

const useStyles = makeStyles({
  videoElement: (props: any) => {
    if (props.isFullscreen) return { width: "100%", height: "100vh" };
    if (props.media.kind === "MPEG-4 video file") return { width: "360px" };

    return { width: "0px" };
  },
  playerCtrlContainer: (props: any) =>
    props.xsDown
      ? { height: "35vh", backgroundColor: colors.grey[300] }
      : {
          height: "15vh",
          backgroundColor: colors.grey[300],
        },
});

interface ContainerProps {
  media: Media;
  style?: any;
}

const AppPlayer: React.FC<ContainerProps> = ({ media, style }) => {
  let videoPlayer = React.useRef<HTMLVideoElement>(null);
  let videoRoot = React.useRef<HTMLDivElement>(null);

  const [addPlay] = useMutation(addPlayMutation);
  const [ctrlsOpen, setCtrlsOpen] = React.useState(true);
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
      const mediaUri = mediaRootLoc + "media" + media.location;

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

  function isFirstPlaying() {
    return false;
  }

  function previous() {}

  function isLastPlaying() {
    return false;
  }
  function next() {}

  function onHandleEnd() {
    setCurrentPos(0);
    setCurrentTime(0);
    setPlaying(false);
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
      <Grid style={style} container direction="column">
        <Grid item>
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
            onEnded={onHandleEnd}
          ></video>
        </Grid>
        <Drawer variant="persistent" anchor="bottom" open={ctrlsOpen}>
          <Box className={classes.playerCtrlContainer}>
            <Grid
              item
              container
              direction="row"
              justifyContent="center"
              alignItems="center"
              spacing={3}
              xs={12}
            >
              <Grid item xs={11} sm={2}>
                <Slider
                  min={0}
                  max={1}
                  step={0.01}
                  value={vol}
                  onChange={(e, v) => {
                    if (typeof v === "number") setVol(v);
                  }}
                />
              </Grid>
              <Grid item container xs={11} sm={9} direction="column">
                <Grid item container xs={12}>
                  <Grid item container xs={6}>
                    {new Date(1000 * currentTime).toISOString().substr(11, 8)}
                  </Grid>
                  <Grid item container xs={6} justifyContent="flex-end">
                    {new Date(duration).toISOString().substr(11, 8)}
                  </Grid>
                </Grid>
                <Grid item container xs={12}>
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
                </Grid>
                <Grid item container justifyContent="center" xs={12}>
                  <Button
                    startIcon={<Icon>skip_previous</Icon>}
                    disabled={isFirstPlaying()}
                    onClick={previous}
                  ></Button>
                  <Button
                    startIcon={
                      playing ? (
                        <Icon>pause</Icon>
                      ) : (
                        <Icon>play_circle_filled</Icon>
                      )
                    }
                    onClick={() => {
                      setPlaying(!playing);
                    }}
                  ></Button>
                  <Button
                    startIcon={<Icon>skip_next</Icon>}
                    disabled={isLastPlaying()}
                    onClick={next}
                  ></Button>
                  <Button
                    startIcon={<Icon>fullscreen</Icon>}
                    onClick={goFullScreen}
                  ></Button>
                  <Button
                    startIcon={<Icon>expand_more</Icon>}
                    onClick={() => setCtrlsOpen(false)}
                  ></Button>
                </Grid>
              </Grid>
            </Grid>
          </Box>
        </Drawer>
      </Grid>
      <Button
        startIcon={<Icon>expand_less</Icon>}
        style={{ position: "absolute", bottom: 0, right: 0 }}
        onClick={() => setCtrlsOpen(true)}
      >
        Show Controls
      </Button>
    </div>
  );
};

export default AppPlayer;
