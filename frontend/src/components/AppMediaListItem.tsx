import React from "react";

import {
  Avatar,
  IconButton,
  ListItem,
  ListItemAvatar,
  ListItemSecondaryAction,
  ListItemText,
  makeStyles,
} from "@material-ui/core";

import { Rating } from "@material-ui/lab";
import { Help, Info } from "@material-ui/icons";
import { Media } from "../interfaces/media";
import { useMediaState } from "./AppStateContext";
import { usePlaylistState } from "./AppPlaylistContext";

const useStyles = makeStyles({
  listprimary: { width: "80%" },
});

interface ContainerProps {
  innerRef?: any;
  media: Media;
  openInfo: (item: Media) => void;
  ratingChange: (mediaID: string, rating: number) => void;
}

const AppMediaListItem: React.FC<ContainerProps> = ({
  innerRef = null,
  media,
  ratingChange,
  openInfo,
  ...props
}) => {
  const classes = useStyles();
  const { setCurrentMedia } = useMediaState();
  const { setPlaylist } = usePlaylistState();

  return (
    <ListItem
      innerRef={innerRef}
      {...props}
      divider
      button
      onClick={() => {
        switch (media.mediaType) {
          case 0:
          case 1:
            setCurrentMedia(media);
            break;
          case 2:
          case 3:
            setPlaylist({ name: media.name, type: media.mediaType });
            break;
        }
      }}
    >
      <ListItemAvatar>
        <Avatar variant="square">
          <Help />
        </Avatar>
      </ListItemAvatar>
      <ListItemText
        classes={{ primary: classes.listprimary }}
        primary={media.name}
        secondary={media.metadata.find((e) => e.name === "artist")?.value}
      />
      <ListItemSecondaryAction>
        <IconButton onClick={() => openInfo(media)}>
          <Info />
        </IconButton>
        <Rating
          name={`mediaRating${media.id}`}
          precision={0.5}
          value={(media.rating / 100) * 5}
          onChange={(e: any, nval: any) => {
            ratingChange(media.id, (nval / 5) * 100);
          }}
        />
      </ListItemSecondaryAction>
    </ListItem>
  );
};

export default AppMediaListItem;
