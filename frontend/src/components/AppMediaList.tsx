import React from "react";
import { Waypoint } from "react-waypoint";
import { reorderPlaylistMutation } from "../graphql";
import { useMutation } from "@apollo/client";
import AppMediaListItem from "./AppMediaListItem";
import AppMediaEditDialog from "./AppMediaEditDialog";
import { MoreVert } from "@mui/icons-material";

import {
  emptyMedia,
  Media,
  MediaType,
} from "../interfaces/media";

import {
  Button,
  IconButton,
  List,
  ListSubheader,
  Typography,
} from "@mui/material";

import {
  DragDropContext,
  Droppable,
  Draggable,
  DropResult,
} from "react-beautiful-dnd";

interface ContainerProps {
  media: Media[];
  albums?: boolean;
  onLoadMore: any;
  playlist: { id: string; name: string; mediaType: number };
}

const AppMediaList: React.FC<ContainerProps> = ({
  media,
  onLoadMore,
  playlist,
}) => {
  const [openInfo, setOpenInfo] = React.useState(false);
  const [infoMedia, setInfoMedia] = React.useState<Media[]>([]);
  const [showSelect, setShowSelect] = React.useState(false);

  const [reorderPlaylist] = useMutation(reorderPlaylistMutation);

  const handleOpenInfo = (item: Media[]) => {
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

  const handleSelect = (media: Media) => {
    let mSelected = infoMedia.slice();
    const mIdx = mSelected.findIndex((m) => m.id === media.id);

    if (mIdx > -1) mSelected = mSelected.filter((m) => m.id !== media.id);
    else mSelected.push(media);

    setInfoMedia(mSelected);
  };

  React.useEffect(() => {
    if (!showSelect) setInfoMedia([]);
  }, [showSelect]);

  return (
    <DragDropContext onDragEnd={handleOnDragEnd}>
      <Droppable droppableId="mediaDroppable">
        {(provided, _snapshot) => (
          <>
            <AppMediaEditDialog
              open={openInfo}
              media={infoMedia.length > 0 ? infoMedia : [emptyMedia]}
              close={handleClose}
            />
            <List
              subheader={
                <ListSubheader
                  style={{ display: "flex", justifyContent: "space-between" }}
                >
                  <div>{playlist.name}</div>
                  <div style={{ display: "flex", alignItems: "center" }}>
                    <Button
                      variant="contained"
                      onClick={() => setShowSelect(!showSelect)}
                    >
                      {showSelect ? <>Cancel</> : <>Select</>}
                    </Button>
                    {showSelect ? (
                      <IconButton onClick={() => handleOpenInfo(infoMedia)}>
                        <MoreVert />
                      </IconButton>
                    ) : null}
                  </div>
                </ListSubheader>
              }
              ref={provided.innerRef}
              {...provided.droppableProps}
            >
              {(() => {
                let elements: JSX.Element[] = [];
                let oldDiskNumber = -1;
                let diskNumber = undefined;

                for (let i = 0; i < media.length; i++) {
                  let dIdx = media[i].metadata.findIndex(
                    (m) => m.name === "diskNumber"
                  );
                  let dnIdx = media[i].metadata.findIndex(
                    (m) => m.name === "diskNames"
                  );

                  if (dIdx > -1 && playlist.mediaType === MediaType.Album) {
                    diskNumber = media[i].metadata[dIdx].value;
                    if (diskNumber !== oldDiskNumber) {
                      oldDiskNumber = diskNumber;
                      elements.push(
                        dnIdx > -1 ? (
                          <Typography>
                            {media[i].metadata[dnIdx].value[diskNumber - 1]}
                          </Typography>
                        ) : (
                          <Typography>Disk {diskNumber}</Typography>
                        )
                      );
                    }
                  }

                  elements.push(
                    <Draggable
                      key={media[i].id}
                      draggableId={media[i].id}
                      index={i}
                    >
                      {(provided, _snapshot) => (
                        <AppMediaListItem
                          innerRef={provided.innerRef}
                          {...provided.draggableProps}
                          {...provided.dragHandleProps}
                          media={media[i]}
                          selected={
                            infoMedia.findIndex((m) => m.id === media[i].id) >
                            -1
                          }
                          onSelect={() => handleSelect(media[i])}
                          showSelect={showSelect}
                        />
                      )}
                    </Draggable>
                  );
                }
                return elements;
              })()}
              <Waypoint onEnter={onLoadMore} />
              {provided.placeholder}
            </List>
          </>
        )}
      </Droppable>
    </DragDropContext>
  );
};

export default AppMediaList;
