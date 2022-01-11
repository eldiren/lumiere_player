import React from "react";
import { makeStyles } from "@mui/styles";

import {
  Slider,
  SliderMarkLabel,
  Button,
  useTheme,
  useMediaQuery,
  colors,
  Typography,
  Tooltip,
  TextField,
  Popover,
  List,
  ListItemButton,
  ListItemText,
  ListItemSecondaryAction,
  IconButton,
} from "@mui/material";

import {
  Bookmark,
  BookmarkAdd,
  Fullscreen,
  Pause,
  PlayCircleFilled,
  SkipNext,
  SkipPrevious,
  Delete,
} from "@mui/icons-material";
import { useMediaState, usePlayerState } from "./AppStateContext";
import { addBookmarkMutation, removeBookmarkMutation } from "../graphql";
import { useMutation } from "@apollo/client";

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
  const [bookmarkEditOpen, setBookmarkEditOpen] = React.useState(false);
  const [noteValue, setNoteValue] = React.useState("");
  const [anchorEl, setAnchorEl] = React.useState<HTMLButtonElement | null>(
    null
  );

  let videoPlayer = React.useRef<HTMLVideoElement>(null);
  let videoRoot = React.useRef<HTMLDivElement>(null);

  const [addBookmark] = useMutation(addBookmarkMutation);
  const [removeBookmark] = useMutation(removeBookmarkMutation);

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

  const handleBookmarkEditClose = () => {
    setAnchorEl(null);
    setBookmarkEditOpen(false);
    setNoteValue("");
  };

  const handleBookmarkEditOpen = (
    event: React.MouseEvent<HTMLButtonElement>
  ) => {
    setAnchorEl(event.currentTarget);
    setBookmarkEditOpen(true);
  };

  const handleAddBookmark = (time: number, note: string) => {
    addBookmark({
      variables: {
        mediaID: currentMedia.id,
        time,
        note,
      },
    });

    handleBookmarkEditClose();
  };

  const handleRemoveBookmark = (time: number) => {
    removeBookmark({
      variables: {
        mediaID: currentMedia.id,
        time,
      },
    });
  };

  const MarkComponent: typeof SliderMarkLabel = (props) => {
    const { children, ...other } = props;
    let note = "";
    if (children) note = children?.toString();

    return (
      <Tooltip key={note} disableFocusListener placement="right" title={note}>
        <SliderMarkLabel key={note} {...other}>
          <Bookmark />
        </SliderMarkLabel>
      </Tooltip>
    );
  };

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
                marks={currentMedia.bookmarks.map((bookmark) => {
                  return {
                    label: bookmark.note,
                    value: bookmark.time / duration,
                  };
                })}
                components={{ MarkLabel: MarkComponent }}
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
                startIcon={<BookmarkAdd />}
                onClick={handleBookmarkEditOpen}
              />
              <Popover
                onClose={handleBookmarkEditClose}
                open={bookmarkEditOpen}
                anchorEl={anchorEl}
              >
                <>
                  <TextField
                    value={noteValue}
                    onChange={(e: any) => {
                      setNoteValue(e.target.value);
                    }}
                  />
                  <Button
                    onClick={() => handleAddBookmark(currentTime, noteValue)}
                  >
                    Add
                  </Button>
                  <List>
                    {currentMedia.bookmarks.map((bookmark) => (
                      <ListItemButton key={bookmark.time}>
                        <ListItemText
                          primary={bookmark.time}
                          secondary={bookmark.note}
                        />
                        <ListItemSecondaryAction>
                          <IconButton
                            onClick={() => handleRemoveBookmark(bookmark.time)}
                          >
                            <Delete />
                          </IconButton>
                        </ListItemSecondaryAction>
                      </ListItemButton>
                    ))}
                  </List>
                </>
              </Popover>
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
