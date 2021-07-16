import "./AppPlaylist.css";

import {
  Box,
  List,
  ListItem,
  CircularProgress,
  ListItemText,
  Typography,
  makeStyles,
} from "@material-ui/core";
import { getPlaylistsQuery } from "../graphql";
import { useQuery } from "@apollo/client";
import { Playlist } from "../interfaces/playlist";
import React from "react";

const useStyles = makeStyles({
  heading: {
    padding: "10px 0px 10px 20px",
    variant: "h5"
  },
});

interface ContainerProps {
  playlistEvent: any;
}

const AppPlaylist: React.FC<ContainerProps> = ({ playlistEvent }) => {
  const classes = useStyles();
  const { error, loading, data } = useQuery(getPlaylistsQuery);

  return (
    <Box flexDirection="column">
      <List>
        <Typography className={classes.heading} variant="h5">
          Library
        </Typography>
        <ListItem divider button onClick={(e) => playlistEvent("Library")}>
          Library
        </ListItem>
        <ListItem divider button onClick={(e) => playlistEvent("Albums")}>
          Albums
        </ListItem>
        <ListItem divider button onClick={(e) => playlistEvent("videos")}>
          Videos
        </ListItem>
        <Typography className={classes.heading} variant="h5">
          Playlists
        </Typography>
        {loading ? (
          <CircularProgress />
        ) : data ? (
          data.getPlaylists.map((playlist: Playlist) => {
            return (
              <ListItem
                key={playlist.id}
                divider
                button
                onClick={(e) => playlistEvent(playlist.name)}
              >
                <ListItemText primary={playlist.name} />
              </ListItem>
            );
          })
        ) : (
          <p>No Playlists</p>
        )}
      </List>
    </Box>
  );
};

export default AppPlaylist;
