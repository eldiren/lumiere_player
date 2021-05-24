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

interface ContainerProps {
  playlistEvent: any;
}

const AppPlaylist: React.FC<ContainerProps> = ({ playlistEvent }) => {
  const { error, loading, data } = useQuery(getPlaylistsQuery);

  function loadPlaylist(playlist: string) {
    playlistEvent(playlist);
  }

  return (
    <Box width="100%" flexDirection="column">
      <List>
        <h2 style={{ paddingLeft: 20 }}>Library</h2>
        <ListItem button onClick={(e) => loadPlaylist("songs")}>
          Songs
        </ListItem>
        <Divider />
        <ListItem button onClick={(e) => loadPlaylist("albums")}>
          Albums
        </ListItem>
        <Divider />
        <ListItem button onClick={(e) => loadPlaylist("videos")}>
          Videos
        </ListItem>
        <Divider />
        <h2 style={{ paddingLeft: 20 }}>Playlists</h2>
        {loading ? (
          <CircularProgress />
        ) : data ? (
          data.getPlaylists.map((playlist: Playlist) => {
            return (
              <>
                <ListItem button onClick={(e) => loadPlaylist(playlist.name)}>
                  <p>{playlist.name}</p>
                </ListItem>
                <Divider />
              </>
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
