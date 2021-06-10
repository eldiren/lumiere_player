import "./AppPlaylist.css";

import {
  Box,
  Divider,
  List,
  ListItem,
  CircularProgress,
} from "@material-ui/core";
import { getPlaylistsQuery } from "../graphql";
import { useQuery } from "@apollo/client";
import { Playlist } from "../interfaces/playlist";
import React from "react";

interface ContainerProps {
  playlistEvent: any;
}

const AppPlaylist: React.FC<ContainerProps> = ({ playlistEvent }) => {
  const { error, loading, data } = useQuery(getPlaylistsQuery);

  return (
    <Box width="100%" flexDirection="column" style={{maxHeight: 800, overflow: 'auto'}}>
      <List>
        <h2 style={{ paddingLeft: 20 }}>Library</h2>
        <ListItem button onClick={(e) => playlistEvent("songs")}>
          Songs
        </ListItem>
        <Divider />
        <ListItem button onClick={(e) => playlistEvent("albums")}>
          Albums
        </ListItem>
        <Divider />
        <ListItem button onClick={(e) => playlistEvent("videos")}>
          Videos
        </ListItem>
        <Divider />
        <h2 style={{ paddingLeft: 20 }}>Playlists</h2>
        {loading ? (
          <CircularProgress />
        ) : data ? (
          data.getPlaylists.map((playlist: Playlist) => {
            return (
              <React.Fragment key={playlist.id}>
                <ListItem button onClick={(e) => playlistEvent(playlist.name)}>
                  <p>{playlist.name}</p>
                </ListItem>
                <Divider />
              </React.Fragment>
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
