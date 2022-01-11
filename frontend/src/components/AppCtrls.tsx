import React from "react";
import { makeStyles } from "@mui/styles";

import {
  Slider,
  Button,
  useTheme,
  useMediaQuery,
  colors,
  Typography,
} from "@mui/material";

import {
  Fullscreen,
  Pause,
  PlayCircleFilled,
  SkipNext,
  SkipPrevious,
} from "@mui/icons-material";
import { useMediaState, usePlayerState } from "./AppStateContext";

const useStyles = makeStyles({
  mainContainer: {
    width: "100%",
    height: "100%",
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
    minWidth: "65px",
    padding: "20px",
    justifyContent: "center",
    alignItems: "center",
    gridArea: "vol",
  },
  title: {
    width: "30vw",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textAlign: "center"
  },
});

interface ContainerProps {
  style?: any;
}

const AppCtrls: React.FC<ContainerProps> = ({ style }) => {
  let videoPlayer = React.useRef<HTMLVideoElement>(null);
  let videoRoot = React.useRef<HTMLDivElement>(null);

  const { currentMedia, setTogglePrevMedia, setToggleNextMedia } =
    useMediaState();
  const {
    playing,
    setPlaying,
    vol,
    setVol,
    currentTime,
    setTogglePlayPosition,
    currentPos,
    setCurrentPos,
    setToggleFullscreen,
    duration,
  } = usePlayerState();

  const theme = useTheme();
  const xsDown = useMediaQuery(theme.breakpoints.down("xs"));

  const classes = useStyles({ xsDown });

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

  return (
    <div ref={videoRoot}>
      <div className={classes.mainContainer} style={style}>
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
              <Typography className={classes.title} variant="h6">{currentMedia.name}</Typography>
              <div>
                <Typography>
                  {new Date(duration * 1000).toISOString().substr(11, 8)}
                </Typography>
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
                    setCurrentPos(v);
                    setTogglePlayPosition(true);
                  }
                }}
              />
            </div>
            <div className={classes.playerCtrls}>
              <Button
                startIcon={<SkipPrevious />}
                onClick={() => setTogglePrevMedia(true)}
              />
              <Button
                startIcon={playing ? <Pause /> : <PlayCircleFilled />}
                onClick={() => {
                  setPlaying(!playing);
                }}
              />
              <Button
                startIcon={<SkipNext />}
                onClick={() => setToggleNextMedia(true)}
              />
              <Button
                startIcon={<Fullscreen />}
                onClick={() => setToggleFullscreen(true)}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AppCtrls;
