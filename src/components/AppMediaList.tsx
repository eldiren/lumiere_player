import React from "react";
import { Playlist, PlaylistItem } from "../interfaces/playlist";
import { Waypoint } from "react-waypoint";
import "./AppMediaList.css";
import {
  DragDropContext,
  Droppable,
  Draggable,
  DropResult,
} from "react-beautiful-dnd";
import {
  Avatar,
  Collapse,
  Icon,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
} from "@material-ui/core";
import { Media } from "../interfaces/media";
import { reorderPlaylistMutation } from "../graphql";
import { useMutation } from "@apollo/client";
import { ArrowDropDown, ArrowDropUp, Help } from "@material-ui/icons";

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
  mediaChange: (media: Media) => void;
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

  const [reorderPlaylist] = useMutation(reorderPlaylistMutation);

  function handleOpen(index: number) {
    setOpen({ [index]: true });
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
                      <ListItem
                        key={m.item.id}
                        divider
                        button
                        onClick={(e) => {
                          mediaChange(m.item);
                        }}
                      >
                        <ListItemText
                          primary={m.item.name}
                          secondary={m.item.artist}
                        />
                      </ListItem>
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
                      <ListItem
                        innerRef={provided.innerRef}
                        {...provided.draggableProps}
                        {...provided.dragHandleProps}
                        divider
                        button
                        onClick={(e) => {
                          mediaChange(media.item);
                        }}
                      >
                        <ListItemText
                          primary={media.item.name}
                          secondary={media.item.artist}
                        />
                      </ListItem>
                    )}
                  </Draggable>
                );
              })}
            <Waypoint
              onEnter={() => {
                onLoadMore();
              }}
            />
          </List>
        )}
      </Droppable>
    </DragDropContext>
  );
};

export default AppMediaList;
