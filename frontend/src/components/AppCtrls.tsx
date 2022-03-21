import React from "react";
import { useMediaState, usePlayerState } from "./AppStateContext";
import { useMutation } from "@apollo/client";
import { usePlaylistState } from "./AppPlaylistContext";
import AppMediaEditDialog from "./AppMediaEditDialog";

import {
  Slider,
  SliderMarkLabel,
  Button,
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
  styled,
  Rating,
  ListItem,
  Collapse,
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
  Menu,
  ChevronRight,
} from "@mui/icons-material";

import {
  addBookmarkMutation,
  changeRatingMutation,
  removeBookmarkMutation,
} from "../graphql";

const TrackTitle = styled(Typography)(() => ({
  width: "30vw",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textAlign: "center",
}));

const MainContainer = styled("div")(() => ({
  width: "100%",
  height: "100%",
}));

const PlayerCtrls = styled("div")(() => ({
  display: "flex",
  gridArea: "ctrls",
  justifyContent: "center",
}));

const PlayerCtrlContainer = styled("div")(() => ({
  display: "grid",
  gridTemplate: '"vol time" 1fr "vol track" 1fr  "vol ctrls" 1fr / 1fr 3fr',
  backgroundColor: colors.grey[600],
}));

const TimesContainer = styled("div")(() => ({
  display: "flex",
  justifyContent: "space-around",
  alignItems: "center",
  gridArea: "time",
}));

const TimeTrack = styled("div")(() => ({
  gridArea: "track",
}));

const Vol = styled("div")(() => ({
  display: "flex",
  padding: "20px",
  justifyContent: "center",
  alignItems: "center",
  gridArea: "vol",
}));

interface ContainerProps {
  style?: any;
}

const AppCtrls: React.FC<ContainerProps> = ({ style }) => {
  const [bookmarkEditOpen, setBookmarkEditOpen] = React.useState(false);
  const [openInfo, setOpenInfo] = React.useState(false);
  const [mediaMenuOpen, setMediaMenuOpen] = React.useState(false);
  const [collectionMenuOpen, setCollectionMenuOpen] = React.useState(false);
  const [noteValue, setNoteValue] = React.useState("");
  const [anchorEl, setAnchorEl] = React.useState<HTMLButtonElement | null>(
    null
  );
  const [mediaMenuAnchorEl, setMediaMenuAnchorEl] =
    React.useState<HTMLButtonElement | null>(null);

  let videoRoot = React.useRef<HTMLDivElement>(null);

  const [addBookmark] = useMutation(addBookmarkMutation);
  const [removeBookmark] = useMutation(removeBookmarkMutation);
  const [changeRating] = useMutation(changeRatingMutation);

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

  const { setPlaylist } = usePlaylistState();

  const handleMediaMenuClose = () => {
    setMediaMenuAnchorEl(null);
    setMediaMenuOpen(false);
  };

  const handleMediaMenuOpen = (event: React.MouseEvent<HTMLButtonElement>) => {
    setMediaMenuAnchorEl(event.currentTarget);
    setMediaMenuOpen(true);
  };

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
      <AppMediaEditDialog
        open={openInfo}
        media={currentMedia}
        close={() => setOpenInfo(false)}
      />
      <MainContainer style={style}>
        <div>
          <PlayerCtrlContainer>
            <Vol>
              <Slider
                min={0}
                max={1}
                step={0.01}
                value={vol}
                onChange={(e, v) => {
                  if (typeof v === "number") setVol(v);
                }}
              />
            </Vol>
            <TimesContainer>
              <div>
                {new Date(1000 * currentTime).toISOString().substr(11, 8)}
              </div>
              <div style={{ display: "flex", flexDirection: "row" }}>
                <TrackTitle variant="h6">{currentMedia.name}</TrackTitle>
                <IconButton onClick={handleMediaMenuOpen}>
                  <Menu />
                </IconButton>
                <Popover
                  onClose={handleMediaMenuClose}
                  open={mediaMenuOpen}
                  anchorEl={mediaMenuAnchorEl}
                >
                  <List>
                    <ListItem>
                      <Rating
                        name={`mediaRating${currentMedia.id}`}
                        precision={0.5}
                        value={(currentMedia.rating / 100) * 5}
                        onChange={(_e: any, nval: any) => {
                          changeRating({
                            variables: {
                              mediaID: currentMedia.id,
                              rating: (nval / 5) * 100,
                            },
                          });
                        }}
                      />
                    </ListItem>
                    <ListItemButton onClick={() => setOpenInfo(true)}>
                      <ListItemText primary="Info" />
                    </ListItemButton>
                    <ListItemButton
                      onClick={() => {
                        const albumData = currentMedia.metadata.filter(
                          (m) => m.name === "album"
                        );
                        if (albumData)
                          setPlaylist({
                            id: "",
                            name: albumData[0].value,
                            mediaType: 3,
                            offset: 0,
                          });
                        handleMediaMenuClose();
                      }}
                    >
                      <ListItemText primary="Go to Album" />
                    </ListItemButton>
                    <ListItemButton
                      onClick={() => setCollectionMenuOpen(!collectionMenuOpen)}
                    >
                      <ListItemText primary="Show in Collection" />
                      <ChevronRight />
                    </ListItemButton>
                    <Collapse
                      in={collectionMenuOpen}
                      timeout="auto"
                      unmountOnExit
                    >
                      <List component="div" disablePadding>
                        {currentMedia.parents.map((p) => (
                          <ListItemButton
                            key={p.parent.id}
                            onClick={() => {
                              setPlaylist({
                                id: p.parent.id,
                                name: p.parent.name,
                                mediaType: 2,
                                offset: p.order > 0 ? p.order : 0,
                              });

                              setCollectionMenuOpen(false);
                              handleMediaMenuClose();
                            }}
                          >
                            <ListItemText primary={p.parent.name} />
                          </ListItemButton>
                        ))}
                      </List>
                    </Collapse>
                  </List>
                </Popover>
              </div>
              <div>
                <Typography>
                  {new Date(duration * 1000).toISOString().substr(11, 8)}
                </Typography>
              </div>
            </TimesContainer>
            <TimeTrack>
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
            </TimeTrack>
            <PlayerCtrls>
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
            </PlayerCtrls>
          </PlayerCtrlContainer>
        </div>
      </MainContainer>
    </div>
  );
};

export default AppCtrls;
