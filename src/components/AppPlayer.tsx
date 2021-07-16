import React from "react";
import "./AppPlayer.css";
import { Media } from "../interfaces/media";

import { Box, Grid, Slider, Icon, Button } from "@material-ui/core";

import { AppConfig } from "../environments/environment";
import { useMutation } from "@apollo/client";
import { addPlayMutation } from "../graphql";

interface ContainerProps {
  media: Media;
  style?: any;
}

const AppPlayer: React.FC<ContainerProps> = ({ media, style }) => {
  const [addPlay] = useMutation(addPlayMutation);
  const [playing, setPlaying] = React.useState(false);
  const [vol, setVol] = React.useState(0.3);
  const [duration, setDuration] = React.useState(0);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [currentPos, setCurrentPos] = React.useState(0);
  const [accumulatedTime, setAccumulatedTime] = React.useState(0);
  let videoPlayer = React.useRef<HTMLVideoElement>(null);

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
    if (media.kind === "MPEG audio file") {
      const videoEle = videoPlayer.current;

      if (videoEle) {
        let songRootLoc = AppConfig.mediaUrl;
        const songUri = songRootLoc + "media" + media.location;
        videoEle.width = 0;
        if (videoEle.src !== songUri) {
          setCurrentPos(0);
          setCurrentTime(0);
          setAccumulatedTime(0);
          videoEle.src = songUri;
          videoEle.load();
          if (playing) videoEle.play();
        }
      }
    }
    if (media.kind === "MPEG-4 video file") {
      const videoEle = videoPlayer.current;

      if (videoEle) {
        let songRootLoc = AppConfig.mediaUrl;
        const songUri = songRootLoc + "media" + media.location;
        videoEle.width = 360;
        if (videoEle.src !== songUri) {
          setCurrentPos(0);
          setCurrentTime(0);
          setAccumulatedTime(0);
          videoEle.src = songUri;
          videoEle.load();
          if (playing) videoEle.play();
        }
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

  function setPlayhead(v: number) {
    const videoEle = videoPlayer.current;

    if (videoEle) {
      videoEle.currentTime = v * duration;
    }
  }

  function goFullScreen() {
    const videoEle = videoPlayer.current;

    if (videoEle) {
      videoEle.requestFullscreen();
    }
  }

  return (
    <Grid style={style} container direction="column">
      <Grid item>
        <video
          width="0"
          style={{ display: "block" }}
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
        ></video>
      </Grid>
      <Box height="100%" bgcolor="grey.300">
        <Grid
          item
          container
          direction="row"
          justify="center"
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
              <Grid item container xs={6} justify="flex-end">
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
            <Grid item container justify="center" xs={12}>
              <Button
                startIcon={<Icon>skip_previous</Icon>}
                disabled={isFirstPlaying()}
                onClick={previous}
              ></Button>
              <Button
                startIcon={
                  playing ? <Icon>pause</Icon> : <Icon>play_circle_filled</Icon>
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
            </Grid>
          </Grid>
        </Grid>
      </Box>
    </Grid>
  );
};

export default AppPlayer;
