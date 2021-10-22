import React from "react";
import {
  emptyPlaylistItem,
  Playlist,
  PlaylistItem,
} from "../interfaces/playlist";
import { Waypoint } from "react-waypoint";
import {
  DragDropContext,
  Droppable,
  Draggable,
  DropResult,
} from "react-beautiful-dnd";
import {
  Avatar,
  Collapse,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
} from "@material-ui/core";
import { changeRatingMutation, reorderPlaylistMutation } from "../graphql";
import { useMutation } from "@apollo/client";
import { ArrowDropDown, ArrowDropUp, Help } from "@material-ui/icons";
import AppMediaListItem from "./AppMediaListItem";
import AppMediaEditDialog from "./AppMediaEditDialog";

const groupBy = (key: string, arr: PlaylistItem[]) =>
  arr.reduce<Playlist[]>((cache, media) => {
    const idx = cache.findIndex((obj) => obj.name === media.item[key]);
    if (idx !== -1) cache[idx].media.push(media);
    else cache.push({ id: media.id, name: media.item[key], media: [media] });

    return cache;
  }, []);

interface ContainerProps {
  media: PlaylistItem[];
  playlist: string;
  albums?: boolean;
  mediaChange: (item: PlaylistItem) => void;
  onLoadMore: any;
}

const AppMediaList: React.FC<ContainerProps> = ({
  media,
  playlist,
  mediaChange,
  onLoadMore,
  albums = false,
}) => {
  const [open, setOpen] = React.useState<{ [key: number]: any }>({});
  const [openInfo, setOpenInfo] = React.useState(false);
  const [infoMedia, setInfoMedia] =
    React.useState<PlaylistItem>(emptyPlaylistItem);

  const [reorderPlaylist] = useMutation(reorderPlaylistMutation);
  const [changeRating] = useMutation(changeRatingMutation);

  function handleOpen(index: number) {
    setOpen({ [index]: true });
  }

  function ratingChange(mediaID: string, rating: number) {
    changeRating({
      variables: {
        mediaID,
        rating,
      },
    });
  }

  function handleOpenInfo(item: PlaylistItem) {
    setInfoMedia(item);
    setOpenInfo(true);
  }

  function handleClose() {
    setOpenInfo(false);
  }

  function handleOnDragEnd(result: DropResult) {
    if (!result.destination) {
      return;
    }

    const startIdx = result.source.index;
    const endIdx = result.destination.index;

    reorderPlaylist({
      variables: {
        playlist,
        startMediaID: media[startIdx].id,
        endMediaID: media[endIdx].id,
      },
    });
  }

  if (albums) {
    const mediaAlbums = groupBy("album", media);

    return (
      <>
        <AppMediaEditDialog
          open={openInfo}
          media={infoMedia}
          close={handleClose}
        />
        {mediaAlbums.map((playlist, i) => {
          return (
            <List key={playlist.id}>
              <ListItem divider button onClick={() => handleOpen(i)}>
                <ListItemAvatar>
                  <Avatar variant="square">
                    <Help />
                  </Avatar>
                </ListItemAvatar>
                <ListItemText primary={playlist.name} />
                {open[i] ? <ArrowDropDown /> : <ArrowDropUp />}
              </ListItem>
              <Collapse in={open[i]} key={playlist.id}>
                <List>
                  {playlist.media.map((m) => {
                    return (
                      <AppMediaListItem
                        key={m.item.id}
                        mediaChange={mediaChange}
                        ratingChange={ratingChange}
                        media={m}
                        openInfo={handleOpenInfo}
                      />
                    );
                  })}
                </List>
              </Collapse>
            </List>
          );
        })}
        <Waypoint
          onEnter={() => {
            onLoadMore();
          }}
        />
      </>
    );
  }

  return (
    <DragDropContext onDragEnd={handleOnDragEnd}>
      <Droppable droppableId="mediaDroppable">
        {(provided, snapshot) => (
          <>
            <AppMediaEditDialog
              open={openInfo}
              media={infoMedia}
              close={handleClose}
            />
            <List innerRef={provided.innerRef} {...provided.droppableProps}>
              {[...media]
                .sort((a, b) => a.order - b.order)
                .map((media, i) => {
                  return (
                    <Draggable
                      key={media.item.id}
                      draggableId={media.item.id}
                      index={i}
                    >
                      {(provided, snapshot) => (
                        <AppMediaListItem
                          innerRef={provided.innerRef}
                          {...provided.draggableProps}
                          {...provided.dragHandleProps}
                          mediaChange={mediaChange}
                          ratingChange={ratingChange}
                          media={media}
                          openInfo={handleOpenInfo}
                        />
                      )}
                    </Draggable>
                  );
                })}
              <Waypoint
                onEnter={() => {
                  onLoadMore();
                }}
              />
              {provided.placeholder}
            </List>
          </>
        )}
      </Droppable>
    </DragDropContext>
  );
};

export default AppMediaList;
