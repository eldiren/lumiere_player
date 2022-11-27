import React from "react";
import { useMutation } from "urql";
import { addBookmarkMutation, removeBookmarkMutation } from "../graphql";
import AppMediaMenuButton from "./AppMediaMenuButton";

import {
  playing,
  vol,
  currentTime,
  togglePlayPosition,
  currentPos,
  toggleFullscreen,
  togglePip,
  duration,
  currentMedia,
  togglePrevMedia,
  toggleNextMedia,
} from "../utils/state";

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
  PictureInPicture,
} from "@mui/icons-material";

import {
  AddBookmarkMutationData,
  AddBookmarkMutationVars,
  RemoveBookmarkMutationData,
  RemoveBookmarkMutationVars,
} from "../interfaces/media";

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

const millisecondsToTime = (time: number) => {
  return new Date(1000 * time).toISOString().substr(11, 8);
};

const PlayTimeCounter: React.FC = () => {
  return <Typography>{millisecondsToTime(currentTime.value)}</Typography>;
};

const TimeSlider: React.FC = () => {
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
    <Slider
      min={0}
      max={1}
      step={0.01}
      marks={
        currentMedia.value.bookmarks.length > 1
          ? currentMedia.value.bookmarks.map((bookmark) => {
              return {
                label: bookmark.note,
                value: bookmark.time / duration.value,
              };
            })
          : undefined
      }
      components={{ MarkLabel: MarkComponent }}
      value={currentPos.value ? currentPos.value : 0}
      onChange={(_e, v) => {
        if (typeof v === "number") {
          currentPos.value = v;
          togglePlayPosition.value = true;
        }
      }}
    />
  );
};

const AppCtrls: React.FC<ContainerProps> = ({ style }) => {
  const [bookmarkEditOpen, setBookmarkEditOpen] = React.useState(false);
  const [noteValue, setNoteValue] = React.useState("");
  const [anchorEl, setAnchorEl] = React.useState<HTMLButtonElement | null>(
    null
  );

  const [, addBookmark] = useMutation<
    AddBookmarkMutationData,
    AddBookmarkMutationVars
  >(addBookmarkMutation);
  const [, removeBookmark] = useMutation<
    RemoveBookmarkMutationData,
    RemoveBookmarkMutationVars
  >(removeBookmarkMutation);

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
      mediaID: currentMedia.value._id,
      time,
      note,
    });

    handleBookmarkEditClose();
  };

  const handleRemoveBookmark = (time: number) => {
    removeBookmark({
      mediaID: currentMedia.value._id,
      time,
    });
  };

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <MainContainer style={style}>
        <div>
          <PlayerCtrlContainer>
            <Vol>
              <Slider
                min={0}
                max={1}
                step={0.01}
                value={vol.value}
                onChange={(_e, v) => {
                  if (typeof v === "number") vol.value = v;
                }}
              />
            </Vol>
            <TimesContainer>
              <PlayTimeCounter />
              <div style={{ display: "flex", flexDirection: "row" }}>
                <TrackTitle variant="h6">{currentMedia.value.name}</TrackTitle>
              </div>
              <div>
                <Typography>{millisecondsToTime(duration.value)}</Typography>
                <AppMediaMenuButton media={currentMedia.value} />
              </div>
            </TimesContainer>
            <TimeTrack>
              <TimeSlider />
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
                    onClick={() =>
                      handleAddBookmark(currentTime.value, noteValue)
                    }
                  >
                    Add
                  </Button>
                  <List>
                    {currentMedia.value.bookmarks.map((bookmark) => (
                      <ListItemButton key={bookmark.time}>
                        <ListItemText
                          primary={millisecondsToTime(bookmark.time)}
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
                onClick={() => (togglePrevMedia.value = true)}
              />
              <Button
                startIcon={playing.value ? <Pause /> : <PlayCircleFilled />}
                onClick={() => {
                  playing.value = !playing.value;
                }}
              />
              <Button
                startIcon={<SkipNext />}
                onClick={() => (toggleNextMedia.value = true)}
              />
              <Button
                startIcon={<Fullscreen />}
                onClick={() => (toggleFullscreen.value = true)}
              />
              <Button
                startIcon={<PictureInPicture />}
                onClick={() => (togglePip.value = true)}
              />
            </PlayerCtrls>
          </PlayerCtrlContainer>
        </div>
      </MainContainer>
    </div>
  );
};

export default AppCtrls;
