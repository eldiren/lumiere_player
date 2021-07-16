import React from "react";
import { Media } from "../interfaces/media";
import { Playlist, PlaylistItem } from "../interfaces/playlist";
import { Waypoint } from "react-waypoint";
import "./AppMediaList.css";

import {
  Collapse,
  Icon,
  List,
  ListItem,
  ListItemText,
} from "@material-ui/core";

const groupBy = (key: string, arr: PlaylistItem[]) =>
  arr.reduce<Playlist[]>((cache, media) => {
    const idx = cache.findIndex((obj) => obj.name === media.item[key]);
    if (idx !== -1) cache[idx].media.push(media);
    else cache.push({ id: media.id, name: media.item[key], media: [media] });

    return cache;
  }, []);

interface ContainerProps {
  media: PlaylistItem[];
  albums?: boolean;
  mediaChange: any;
  onLoadMore: any;
}

const AppMediaList: React.FC<ContainerProps> = ({
  media,
  mediaChange,
  onLoadMore,
  albums = false,
}) => {
  const [open, setOpen] = React.useState<{ [key: number]: any }>({});

  function handleOpen(index: number) {
    setOpen({ [index]: true });
  }

  if (albums) {
    const mediaAlbums = groupBy("album", media);

    return (
      <>
        {mediaAlbums.map((playlist, i) => {
          return (
            <List key={playlist.id}>
              <ListItem divider button onClick={() => handleOpen(i)}>
                <ListItemText primary={playlist.name} />
                {open[i] ? (
                  <Icon>arrow_drop_down</Icon>
                ) : (
                  <Icon>arrow_drop_up</Icon>
                )}
              </ListItem>
              <Collapse in={open[i]} key={playlist.id}>
                <List>
                  {playlist.media.map((m) => {
                    return (
                      <ListItem
                        key={m.item.id}
                        divider
                        button
                        onClick={(e) => {
                          mediaChange(m.item);
                        }}
                      >
                        <ListItemText
                          primary={m.item.name}
                          secondary={m.item.artist}
                        />
                      </ListItem>
                    );
                  })}
                </List>
              </Collapse>
            </List>
          );
        })}
        <Waypoint
          onEnter={() => {
            onLoadMore();
          }}
        />
      </>
    );
  }

  return (
    <List>
      {media.map((media) => {
        return (
          <React.Fragment key={media.item.id}>
            <ListItem
              divider
              button
              onClick={(e) => {
                mediaChange(media.item);
              }}
            >
              <ListItemText
                primary={media.item.name}
                secondary={media.item.artist}
              />
            </ListItem>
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
