import React from "react";
import { useMutation } from "@apollo/client";
import { usePlaylistState } from "./AppPlaylistContext";
import { changeRatingMutation } from "../graphql";
import { Media } from "../interfaces/media";
import { ChevronRight } from "@mui/icons-material";
import AppMediaEditDialog from "./AppMediaEditDialog";

import {
  Collapse,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Popover,
  Rating,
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
  const [openInfo, setOpenInfo] = React.useState(false);
  const [collectionMenuOpen, setCollectionMenuOpen] = React.useState(false);
  const [changeRating] = useMutation(changeRatingMutation);
  const { setPlaylist } = usePlaylistState();

  return (
    <>
      <AppMediaEditDialog
        open={openInfo}
        media={[media]}
        close={() => setOpenInfo(false)}
      />
      <Popover onClose={close} open={open} anchorEl={anchorElement}>
        <List>
          <ListItem>
            <Rating
              name={`mediaRating${media.id}`}
              precision={0.5}
              value={(media.rating / 100) * 5}
              onChange={(_e: any, nval: any) => {
                changeRating({
                  variables: {
                    mediaID: media.id,
                    rating: (nval / 5) * 100,
                  },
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
          <ListItemButton
            onClick={() => {
              const albumData = media.metadata.filter(
                (m) => m.name === "album"
              );
              if (albumData)
                setPlaylist({
                  id: "",
                  name: albumData[0].value,
                  mediaType: 3,
                  offsetID: "",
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
                  key={p.parent.id}
                  onClick={() => {
                    setPlaylist({
                      id: p.parent.id,
                      name: p.parent.name,
                      mediaType: 2,
                      offsetID: media.id,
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
        </List>
      </Popover>
    </>
  );
};

export default AppMediaMenu;
