import React from "react";
import "./AppPlayer.css";
import { Track } from "../interfaces/track";

import { Box, Grid, Slider, Icon, Button } from "@material-ui/core";

import { AppConfig } from '../environments/environment';

interface ContainerProps {
  track: Track;
}

const AppPlayer: React.FC<ContainerProps> = ({ track }) => {
  const [playing, setPlaying] = React.useState(false);
  const [vol, setVol] = React.useState(0.3);
  const [duration, setDuration] = React.useState(0);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [currentPos, setCurrentPos] = React.useState(0);
  let videoPlayer = React.useRef<HTMLVideoElement>(null);

  //console.log(track.name);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;

    if (videoEle) videoEle.volume = vol;
  }, [vol]);

  React.useEffect(() => {
    //const videoEle = videoPlayer.current;
    //if (videoEle) videoEle.volume = vol;
  }, []);

  React.useEffect(() => {
    if (track.kind == "MPEG audio file") {
      const videoEle = videoPlayer.current;

      if (videoEle) {
        let songRootLoc = AppConfig.mediaUrl;
        const songUri = songRootLoc + "media" + track.location;
        if (videoEle.src != songUri) {
          setCurrentPos(0);
          setCurrentTime(0);
          videoEle.src = songUri;
          videoEle.load();
          if (playing) videoEle.play();
        }
      }
    }
  }, [track]);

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

  return (
    <Grid container direction="column">
      <Grid item>
        <video
          playsInline
          ref={videoPlayer}
          onLoadedData={(e) => {
            setDuration(e.currentTarget.duration);
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
            setCurrentPos(e.currentTarget.currentTime / duration);
          }}
        ></video>
      </Grid>
      <Box bgcolor="grey.300">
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
            </Grid>
          </Grid>
        </Grid>
      </Box>
    </Grid>
  );
};

export default AppPlayer;
