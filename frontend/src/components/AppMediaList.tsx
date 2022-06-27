import React from "react";
import { getPlaylistMediaQuery, reorderPlaylistMutation } from "../graphql";
import { useQuery, useMutation } from "@apollo/client";
import { useMediaState } from "./AppStateContext";
import { usePlaylistState } from "./AppPlaylistContext";
import AppMediaEditDialog from "./AppMediaEditDialog";
import { MoreVert } from "@mui/icons-material";
import { Waypoint } from "react-waypoint";
import AppMediaListItem from "./AppMediaListItem";

import {
  Box,
  List,
  CircularProgress,
  ListSubheader,
  Button,
  IconButton,
  Typography,
} from "@mui/material";

import {
  emptyMedia,
  GetPlaylistMediaData,
  GetPlaylistMediaVars,
  Media,
  MediaType,
} from "../interfaces/media";

import {
  DragDropContext,
  Draggable,
  Droppable,
  DropResult,
} from "react-beautiful-dnd";

interface ContainerProps {
  style?: any;
}

const AppMediaList: React.FC<ContainerProps> = ({ style }) => {
  const { playlist } = usePlaylistState();
  const [openInfo, setOpenInfo] = React.useState(false);
  const [infoMedia, setInfoMedia] = React.useState<Media[]>([]);
  const [showSelect, setShowSelect] = React.useState(false);
  const { getMedia, currentMedia, togglePrevMedia, toggleNextMedia } =
    useMediaState();

  const { data, loading, fetchMore } = useQuery<
    GetPlaylistMediaData,
    GetPlaylistMediaVars
  >(getPlaylistMediaQuery, {
    variables: {
      playlist: {
        id: playlist.id,
        name: playlist.name,
        mediaType: playlist.mediaType,
      },
      limit: 10,
      mediaID: playlist.offsetID,
    },
  });

  const [reorderPlaylist] = useMutation(reorderPlaylistMutation);

  React.useEffect(() => {
    if (data) {
      if (togglePrevMedia) {
        const mIdx = data.getPlaylistMedia.findIndex(
          (e: Media) => e.id === currentMedia.id
        );
        if (mIdx > 0) {
          const prevMedia: Media = data.getPlaylistMedia[mIdx - 1];
          if (prevMedia) getMedia(prevMedia.id);
        }
      }

      if (toggleNextMedia) {
        const mIdx = data.getPlaylistMedia.findIndex(
          (e: Media) => e.id === currentMedia.id
        );
        if (mIdx < data.getPlaylistMedia.length) {
          const nextMedia: Media = data.getPlaylistMedia[mIdx + 1];
          if (nextMedia) getMedia(nextMedia.id);
        }
      }
    }
  }, [togglePrevMedia, toggleNextMedia]);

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
    const media = data?.getPlaylistMedia;
    
    if (media) {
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
    <>
      <AppMediaEditDialog
        open={openInfo}
        media={infoMedia.length > 0 ? infoMedia : [emptyMedia]}
        close={handleClose}
      />
      <Box style={style} flexDirection="column">
        <List
          subheader={
            <ListSubheader
              style={{
                display: "flex",
                justifyContent: "space-between",
              }}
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
        >
          {loading ? (
            <CircularProgress />
          ) : data ? (
            <DragDropContext onDragEnd={handleOnDragEnd}>
              <Droppable droppableId="mediaDroppable">
                {(provided, _snapshot) => (
                  <div ref={provided.innerRef} {...provided.droppableProps}>
                    {(() => {
                      let elements: JSX.Element[] = [];
                      let oldDiskNumber = -1;
                      let diskNumber = undefined;

                      for (let i = 0; i < data.getPlaylistMedia.length; i++) {
                        let dIdx = data.getPlaylistMedia[i].metadata.findIndex(
                          (m) => m.name === "diskNumber"
                        );
                        let dnIdx = data.getPlaylistMedia[i].metadata.findIndex(
                          (m) => m.name === "diskNames"
                        );

                        if (
                          dIdx > -1 &&
                          playlist.mediaType === MediaType.Album
                        ) {
                          diskNumber =
                            data.getPlaylistMedia[i].metadata[dIdx].value;
                          if (diskNumber !== oldDiskNumber) {
                            oldDiskNumber = diskNumber;
                            elements.push(
                              dnIdx > -1 ? (
                                <Typography>
                                  {
                                    data.getPlaylistMedia[i].metadata[dnIdx]
                                      .value[diskNumber - 1]
                                  }
                                </Typography>
                              ) : (
                                <Typography>Disk {diskNumber}</Typography>
                              )
                            );
                          }
                        }

                        elements.push(
                          <Draggable
                            key={data.getPlaylistMedia[i].id}
                            draggableId={data.getPlaylistMedia[i].id}
                            index={i}
                          >
                            {(provided, _snapshot) => (
                              <AppMediaListItem
                                innerRef={provided.innerRef}
                                {...provided.draggableProps}
                                {...provided.dragHandleProps}
                                media={data.getPlaylistMedia[i]}
                                selected={
                                  infoMedia.findIndex(
                                    (m) => m.id === data.getPlaylistMedia[i].id
                                  ) > -1
                                }
                                onSelect={() =>
                                  handleSelect(data.getPlaylistMedia[i])
                                }
                                showSelect={showSelect}
                              />
                            )}
                          </Draggable>
                        );
                      }
                      return elements;
                    })()}
                    <Waypoint
                      onEnter={() => {
                        fetchMore({
                          variables: {
                            playlist: {
                              id: playlist.id,
                              name: playlist.name,
                              mediaType: playlist.mediaType,
                            },
                            limit: 10,
                            mediaID: data.getPlaylistMedia.slice(-1)[0].id,
                          },
                        });
                      }}
                    />
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>
          ) : (
            <p>No Media</p>
          )}
        </List>
      </Box>
    </>
  );
};

export default AppMediaList;
