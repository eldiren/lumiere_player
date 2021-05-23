import './AppPlaylist.css';

import { 
  Box, 
  Divider, 
  List, 
  ListItem
} from '@material-ui/core';

interface ContainerProps { 
  playlistEvent: any
}

const AppPlaylist: React.FC<ContainerProps> = ({playlistEvent}) => {
  function loadPlaylist(playlist:string) {
    playlistEvent(playlist);
  }

  return (
    <Box width="100%" flexDirection="column">
      <List>
        <h2 style={{ paddingLeft: 20 }}>Library</h2>
        <ListItem button onClick={(e) => loadPlaylist('songs')}>Songs</ListItem>
        <Divider/>
        <ListItem button onClick={(e) => loadPlaylist('albums')}>Albums</ListItem>
        <Divider/>
        <ListItem button onClick={(e) => loadPlaylist('videos')}>Videos</ListItem>
        <Divider/>
        <h2 style={{ paddingLeft: 20 }}>Playlists</h2>
        <ListItem button onClick={(e) => loadPlaylist('Road 2023')}>Road 2023</ListItem>
        <Divider/>
        <ListItem button onClick={(e) => loadPlaylist('Road 2024')}>Road 2024</ListItem>
        <Divider/>
      </List>
    </Box>
  );
};

export default AppPlaylist;
