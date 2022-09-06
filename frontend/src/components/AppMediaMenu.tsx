import React from "react";
import { useMutation } from "urql";
import { usePlaylistState } from "./AppPlaylistContext";
import { ChevronRight } from "@mui/icons-material";
import AppMediaEditDialog from "./AppMediaEditDialog";
import { useNavNotificationState } from "./AppStateContext";
import { NavOperationType } from "../interfaces/navnotification";

import {
  changeRatingMutation,
  deleteMediaMutation,
} from "../graphql";

import {
  ChangeRatingMutationData,
  ChangeRatingMutationVars,
  DeleteMediaMutationData,
  DeleteMediaMutationVars,
  emptyMedia,
  Media,
  MediaType,
} from "../interfaces/media";

import {
  Collapse,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Popover,
  Rating,
  Typography,
} from "@mui/material";

interface ContainerProps {
  open: boolean;
  media: Media;
  anchorElement: any;
  close: () => void;
}

const AppMediaMenu: React.FC<ContainerProps> = ({
  open,
  media,
  anchorElement,
  close,
}) => {
  const { addNavNotification } = useNavNotificationState();
  const [openInfo, setOpenInfo] = React.useState(false);
  const [collectionMenuOpen, setCollectionMenuOpen] = React.useState(false);
  const [changeRatingResult, changeRating] = useMutation<
    ChangeRatingMutationData,
    ChangeRatingMutationVars
  >(changeRatingMutation);
  const [deleteMediaResult, deleteMedia] = useMutation<
    DeleteMediaMutationData,
    DeleteMediaMutationVars
  >(deleteMediaMutation);
  const { setPlaylist } = usePlaylistState();

  const handleDownloadMedia = () => {
    const mediaUri = media.metadata.find(
      (e: any) => e.name === "location"
    )?.value;

    if (mediaUri) {
      addNavNotification({
        file: null,
        note: `Downloading ${mediaUri}`,
        operation: NavOperationType.Download,
        url: mediaUri,
        extraInfo: {
          id: media._id,
        },
      });
    }
  };

  return (
    <>
      <AppMediaEditDialog
        open={openInfo}
        media={media ? [media] : [emptyMedia]}
        close={() => setOpenInfo(false)}
      />
      <Popover onClose={close} open={open} anchorEl={anchorElement}>
        {media ? (
          <List>
            <ListItem>
              <Rating
                name={`mediaRating${media._id}`}
                precision={0.5}
                value={(media.rating / 100) * 5}
                onChange={(_e: any, nval: any) => {
                  changeRating({
                    mediaID: media._id,
                    rating: (nval / 5) * 100,
                  });
                }}
              />
            </ListItem>
            <ListItemButton
              onClick={() => {
                setOpenInfo(true);
                close();
              }}
            >
              <ListItemText primary="Info" />
            </ListItemButton>
            <ListItemButton onClick={handleDownloadMedia}>
              <ListItemText primary="Download" />
            </ListItemButton>
            <ListItemButton
              onClick={() => {
                const albumData = media.metadata.filter(
                  (m) => m.name === "album"
                );
                if (albumData)
                  setPlaylist({
                    id: media._id,
                    name: albumData[0].value,
                    mediaType: MediaType.Album,
                    offsetID: "",
                    reset: false,
                  });
                close();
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
            <Collapse in={collectionMenuOpen} timeout="auto" unmountOnExit>
              <List component="div" disablePadding>
                {media.parents.map((p) => (
                  <ListItemButton
                    key={p.parent._id}
                    onClick={() => {
                      setPlaylist({
                        id: p.parent._id,
                        name: p.parent.name,
                        mediaType: MediaType.Playlist,
                        offsetID: media._id,
                        reset: false,
                      });

                      setCollectionMenuOpen(false);
                      close();
                    }}
                  >
                    <ListItemText primary={p.parent.name} />
                  </ListItemButton>
                ))}
              </List>
            </Collapse>
            <ListItemButton
              onClick={() => {
                deleteMedia({ mediaID: [media._id] });
                close();
              }}
            >
              <ListItemText
                primary={<Typography color="error">Delete</Typography>}
                color="error"
              />
            </ListItemButton>
          </List>
        ) : (
          <Typography>No media selected</Typography>
        )}
      </Popover>
    </>
  );
};

export default AppMediaMenu;
