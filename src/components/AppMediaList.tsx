import React from "react";
import { Media } from "../interfaces/media";
import { PlaylistItem } from "../interfaces/playlist";
import { Waypoint } from "react-waypoint";
import "./AppMediaList.css";

import {
  Divider,
  List,
  ListItem,
  Typography,
} from "@material-ui/core";


interface ContainerProps {
  media: PlaylistItem[];
  mediaChange: any;
  onLoadMore: any;
}

const AppMediaList: React.FC<ContainerProps> = ({
  media,
  mediaChange,
  onLoadMore,
}) => {
  return (
    <List>
      {media.map((media) => {
        return (
          <React.Fragment key={media.item.id}>
            <ListItem
              button
              onClick={(e) => {
                mediaChange(media.item);
              }}
            >
              <span style={{marginLeft: 8}}>
                <Typography component={"div"}>{media.item.name}</Typography>
                <Typography component={"div"} style={{marginLeft: 8}}>{media.item.artist}</Typography>
              </span>
            </ListItem>
            <Divider />
          </React.Fragment>
        );
      })}
      <Waypoint
          onEnter={() => {
            onLoadMore();
          }}
        />
    </List>
  );
};

export default AppMediaList;
