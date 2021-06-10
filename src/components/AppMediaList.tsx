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
              <p style={{margin: 8}}>
                <h4>{media.name}</h4>
                <h5 style={{margin: 8}}>{media.artist}</h5>
              </p>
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
