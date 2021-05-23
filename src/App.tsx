import React from 'react';
import AppPlayer from './components/AppPlayer';
import AppTracks from './components/AppTracks';
import AppPlaylist from './components/AppPlaylist';
import { emptyTrack, Track } from './interfaces/track';

import { 
  Grid,
  Toolbar, 
  Paper,
  AppBar
} from '@material-ui/core';
import Nav from './components/Nav';

interface ContainerProps { 
  playlist: string
}

const App: React.FC = () => {
  const [currentTrack, setTrack] = React.useState(emptyTrack);
  const [playlist, setPlaylist] = React.useState('Songs');

  //React.useEffect(() => {console.log(currentTrack)},[currentTrack]);

  return (
    <Paper>
      <Grid container direction="column">
        <Grid item>
          <Nav />
        </Grid>
        <Grid item container>
          <Grid item xs={12} sm={3}>
            <AppPlaylist playlistEvent={setPlaylist}></AppPlaylist>
          </Grid>
          <Grid item xs={12} sm={9} direction="column">
            <AppPlayer track={currentTrack}></AppPlayer>
            <AppTracks trackChange={setTrack} playlist={playlist}></AppTracks>
          </Grid>
        </Grid>
      </Grid>
    </Paper>
    )
};

export default App;
