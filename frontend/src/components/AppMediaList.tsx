import React from "react";
import { Waypoint } from "react-waypoint";
import {
  DragDropContext,
  Droppable,
  Draggable,
  DropResult,
} from "react-beautiful-dnd";

import { List } from "@mui/material";
import { changeRatingMutation, reorderPlaylistMutation } from "../graphql";
import { useMutation } from "@apollo/client";
import AppMediaListItem from "./AppMediaListItem";
import AppMediaEditDialog from "./AppMediaEditDialog";
import { emptyMedia, Media } from "../interfaces/media";

interface ContainerProps {
  media: Media[];
  albums?: boolean;
  onLoadMore: any;
  playlist: { id: string, name: string; mediaType: number };
}

const AppMediaList: React.FC<ContainerProps> = ({
  media,
  onLoadMore,
  playlist,
}) => {
  const [open, setOpen] = React.useState<{ [key: number]: any }>({});
  const [openInfo, setOpenInfo] = React.useState(false);
  const [infoMedia, setInfoMedia] = React.useState<Media>(emptyMedia);

  const [reorderPlaylist] = useMutation(reorderPlaylistMutation);
  const [changeRating] = useMutation(changeRatingMutation);

  const handleOpen = (index: number) => {
    setOpen({ [index]: true });
  };

  const ratingChange = (mediaID: string, rating: number) => {
    changeRating({
      variables: {
        mediaID,
        rating,
      },
    });
  };

  const handleOpenInfo = (item: Media) => {
    setInfoMedia(item);
    setOpenInfo(true);
  };


  const handleClose = () => {
    setOpenInfo(false);
  };

  const handleOnDragEnd = (result: DropResult) => {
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
  };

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
            <List ref={provided.innerRef} {...provided.droppableProps}>
              {[...media]
                .sort((a, b) => a.order - b.order)
                .map((media, i) => {
                  return (
                    <Draggable key={media.id} draggableId={media.id} index={i}>
                      {(provided, snapshot) => (
                        <AppMediaListItem
                          innerRef={provided.innerRef}
                          {...provided.draggableProps}
                          {...provided.dragHandleProps}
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
