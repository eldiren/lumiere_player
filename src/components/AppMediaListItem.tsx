import React from "react";
import { PlaylistItem } from "../interfaces/playlist";
import "./AppMediaList.css";

import {
  Avatar,
  ListItem,
  ListItemAvatar,
  ListItemText,
} from "@material-ui/core";

import { Rating } from "@material-ui/lab";

import { Media } from "../interfaces/media";
import { Help } from "@material-ui/icons";

interface ContainerProps {
  innerRef?: any;
  media: PlaylistItem;
  mediaChange: (media: Media) => void;
  ratingChange: (mediaID: string, rating: number) => void;
}

const AppMediaListItem: React.FC<ContainerProps> = ({
  innerRef = null,
  media,
  mediaChange,
  ratingChange,
  ...props
}) => {
  return (
    <ListItem
      innerRef={innerRef}
      divider
      button
      onClick={() => {
        mediaChange(media.item);
      }}
      {...props}
    >
      <ListItemAvatar>
        <Avatar variant="square">
          <Help />
        </Avatar>
      </ListItemAvatar>
      <ListItemText primary={media.item.name} secondary={media.item.artist} />
      <Rating
        name={`mediaRating${media.item.id}`}
        precision={.5}
        value={(media.item.rating / 100) * 5}
        onChange={(e: any, nval: any) => {
          ratingChange(media.item.id, (nval / 5) * 100);
        }}
      />
    </ListItem>
  );
};

export default AppMediaListItem;
