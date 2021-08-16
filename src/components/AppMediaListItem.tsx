import React from "react";
import { PlaylistItem } from "../interfaces/playlist";
import "./AppMediaList.css";

import {
  Avatar,
  IconButton,
  ListItem,
  ListItemAvatar,
  ListItemIcon,
  ListItemSecondaryAction,
  ListItemText,
  makeStyles,
} from "@material-ui/core";

import { Rating } from "@material-ui/lab";

import { Media } from "../interfaces/media";
import { Help, Info } from "@material-ui/icons";

const useStyles = makeStyles({
  listprimary: { width: "80%" },
});

interface ContainerProps {
  innerRef?: any;
  media: PlaylistItem;
  mediaChange: (item: PlaylistItem) => void;
  ratingChange: (mediaID: string, rating: number) => void;
}

const AppMediaListItem: React.FC<ContainerProps> = ({
  innerRef = null,
  media,
  mediaChange,
  ratingChange,
  ...props
}) => {
  const classes = useStyles();

  return (
    <ListItem
      innerRef={innerRef}
      {...props}
      divider
      button
      onClick={() => {
        mediaChange(media);
      }}
    >
      <ListItemAvatar>
        <Avatar variant="square">
          <Help />
        </Avatar>
      </ListItemAvatar>
      <ListItemText
        classes={{ primary: classes.listprimary }}
        primary={media.item.name}
        secondary={media.item.artist}
      />
      <ListItemSecondaryAction>
        <IconButton onClick={() => {}}>
          <Info />
        </IconButton>
        <Rating
          name={`mediaRating${media.item.id}`}
          precision={0.5}
          value={(media.item.rating / 100) * 5}
          onChange={(e: any, nval: any) => {
            ratingChange(media.item.id, (nval / 5) * 100);
          }}
        />
      </ListItemSecondaryAction>
    </ListItem>
  );
};

export default AppMediaListItem;
