import React from "react";
import { useQuery, useMutation } from "urql";
import { useMediaState } from "./AppStateContext";
import { usePlaylistState } from "./AppPlaylistContext";
import AppMediaEditDialog from "./AppMediaEditDialog";
import { MoreVert, Refresh } from "@mui/icons-material";
import { Waypoint } from "react-waypoint";
import AppMediaListItem from "./AppMediaListItem";

import {
  getMediaQuery,
  getPlaylistMediaQuery,
  reorderPlaylistMutation,
} from "../graphql";

import {
  Box,
  List,
  CircularProgress,
  ListSubheader,
  Button,
  IconButton,
  Typography,
  styled,
} from "@mui/material";

import {
  emptyMedia,
  GetMediaQueryData,
  GetPlaylistMediaData,
  GetPlaylistMediaVars,
  Media,
  MediaType,
  ReorderPlaylistMutationData,
  ReorderPlaylistMutationVars,
} from "../interfaces/media";

import {
  DragDropContext,
  Draggable,
  Droppable,
  DropResult,
} from "react-beautiful-dnd";
import AppMediaMenuButton from "./AppMediaMenuButton";

const ButtonContainer = styled("div")(() => ({
  display: "flex",
  alignItems: "center",
  flexDirection: "row",
}));

interface ContainerProps {
  style?: any;
}

const AppMediaList: React.FC<ContainerProps> = ({ style }) => {
  const { playlist, setPlaylist } = usePlaylistState();
  const [openInfo, setOpenInfo] = React.useState(false);
  const [infoMedia, setInfoMedia] = React.useState<Media[]>([]);
  const [showSelect, setShowSelect] = React.useState(false);
  const { getMedia, currentMedia, togglePrevMedia, toggleNextMedia } =
    useMediaState();

  const [{ data: playlistMedia }] = useQuery<GetMediaQueryData>({
    query: getMediaQuery,
    variables: { mediaID: playlist.id },
  });

  const [{ data, fetching }] = useQuery<
    GetPlaylistMediaData,
    GetPlaylistMediaVars
  >({
    query: getPlaylistMediaQuery,
    variables: {
      playlist: {
        id: playlist.id,
        name: playlist.name,
        mediaType: playlist.mediaType,
      },
      limit: 10,
      mediaID: playlist.offsetID,
      reset: playlist.reset,
    },
  });

  const [reorderPlaylistResult, reorderPlaylist] = useMutation<
    ReorderPlaylistMutationData,
    ReorderPlaylistMutationVars
  >(reorderPlaylistMutation);

  React.useEffect(() => {
    if (data) {
      if (togglePrevMedia) {
        const mIdx = data.getPlaylistMedia.findIndex(
          (e: Media) => e._id === currentMedia._id
        );
        if (mIdx > 0) {
          const prevMedia: Media = data.getPlaylistMedia[mIdx - 1];
          if (prevMedia) getMedia(prevMedia._id);
        }
      }

      if (toggleNextMedia) {
        const mIdx = data.getPlaylistMedia.findIndex(
          (e: Media) => e._id === currentMedia._id
        );
        if (mIdx < data.getPlaylistMedia.length) {
          const nextMedia: Media = data.getPlaylistMedia[mIdx + 1];
          if (nextMedia) getMedia(nextMedia._id);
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
    if (
      !result.destination ||
      (result.destination.droppableId === result.source.droppableId &&
        result.destination.index === result.source.index)
    )
      return;

    if (
      [MediaType.Playlist, MediaType.Collection].includes(playlist.mediaType)
    ) {
      const media = data?.getPlaylistMedia;
      if (media) {
        const srcIdx = result.source.index;
        const destIdx = result.destination.index;
        const pIdx = media[destIdx].parents.findIndex(
          (p) => p.parent._id === playlist.id
        );

        if (pIdx > -1) {
          reorderPlaylist({
            playlist: {
              id: playlist.id,
              name: playlist.name,
              mediaType: playlist.mediaType,
            },
            mediaID: media[srcIdx]._id,
            destinationOrder: media[destIdx].parents[pIdx].order,
            after: srcIdx < destIdx,
          });
        }
      }
    }
  };

  const handleSelect = (media: Media) => {
    let mSelected = infoMedia.slice();
    const mIdx = mSelected.findIndex((m) => m._id === media._id);

    if (mIdx > -1) mSelected = mSelected.filter((m) => m._id !== media._id);
    else mSelected.push(media);

    setInfoMedia(mSelected);
  };

  const handleSelectAll = () => {
    let mSelected: Media[] = [];

    data?.getPlaylistMedia.forEach((m) => {
      mSelected.push(m);
    });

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
              <ButtonContainer>
                <div>{playlist.name}</div>
                <IconButton
                  onClick={() => {
                    setPlaylist({
                      id: playlist.id,
                      name: playlist.name,
                      mediaType: playlist.mediaType,
                      offsetID: "",
                      reset: true,
                    });
                  }}
                >
                  <Refresh />
                </IconButton>
                <AppMediaMenuButton
                  media={playlistMedia ? playlistMedia.getMedia : emptyMedia}
                />
                {showSelect ? (
                  <Button variant="contained" onClick={() => handleSelectAll()}>
                    <Typography>Select All</Typography>
                  </Button>
                ) : null}
              </ButtonContainer>
              <ButtonContainer>
                <Button
                  variant="contained"
                  onClick={() => setShowSelect(!showSelect)}
                >
                  {showSelect ? (
                    <Typography>Cancel</Typography>
                  ) : (
                    <Typography>Select</Typography>
                  )}
                </Button>
                {showSelect ? (
                  <IconButton onClick={() => handleOpenInfo(infoMedia)}>
                    <MoreVert />
                  </IconButton>
                ) : null}
              </ButtonContainer>
            </ListSubheader>
          }
        >
          {fetching ? (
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
                            key={data.getPlaylistMedia[i]._id}
                            draggableId={data.getPlaylistMedia[i]._id}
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
                                    (m) =>
                                      m._id === data.getPlaylistMedia[i]._id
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
                    {fetching ? null : (
                      <Waypoint
                        onEnter={() => {
                          setPlaylist({
                            id: playlist.id,
                            name: playlist.name,
                            mediaType: playlist.mediaType,
                            offsetID: data.getPlaylistMedia.slice(-1)[0]._id,
                            reset: false,
                          });
                        }}
                      />
                    )}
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
