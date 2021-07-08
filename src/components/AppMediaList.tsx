import React from "react";
import { Media } from "../interfaces/media";
import { Waypoint } from "react-waypoint";
import "./AppMediaList.css";

import {
  Divider,
  List,
  ListItem,
  Typography,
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
              <span style={{marginLeft: 8}}>
                <Typography component={"div"}>{media.name}</Typography>
                <Typography component={"div"} style={{marginLeft: 8}}>{media.artist}</Typography>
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
