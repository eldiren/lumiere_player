import React from "react";
import { Media } from "../interfaces/media";
import { Waypoint } from "react-waypoint";
import "./AppMediaList.css";

import {
  Divider,
  List,
  ListItem,
  Icon,
  CircularProgress,
} from "@material-ui/core";

interface ContainerProps {
  media: Media[];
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
      {media.map((media: Media, i: number) => {
        return (
          <React.Fragment key={media.id}>
            <ListItem
              button
              onClick={(e) => {
                mediaChange(media);
              }}
            >
              <Icon color="primary">music_note</Icon>
              <h4>{media.name}</h4>
              <h5> by {media.artist}</h5>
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
