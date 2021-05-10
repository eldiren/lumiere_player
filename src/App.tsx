import React from 'react';
import AppPlayer from './components/AppPlayer';
import AppTracks from './components/AppTracks';
import AppPlaylist from './components/AppPlaylist';
import { emptyTrack, Track } from './interfaces/track';
import { AppConfig } from './environments/environment';

import {
  ApolloClient,
  InMemoryCache,
  ApolloProvider,
  HttpLink,
  from,
  useQuery
} from '@apollo/client';
import { onError } from '@apollo/client/link/error';

import { 
  Box,
  Grid,
  Toolbar, 
  ThemeProvider, 
  createMuiTheme, 
  AppBar
} from '@material-ui/core';
import { grey, orange, purple } from '@material-ui/core/colors';
import { useEffect } from 'react';

const errorLink = onError(({graphQLErrors, networkError}) => {
  if(graphQLErrors) {
    graphQLErrors.map(({ message, locations, path }) => {
      console.log(`Graphql error ${message}`);
    });
  }
});

const link = from([
  errorLink,
  new HttpLink({ uri: AppConfig.apiUrl })
]);

const client = new ApolloClient({
  cache: new InMemoryCache(),
  link: link,
});

const theme = createMuiTheme({
  palette: {
    primary: grey,
    secondary: orange
  }
});

interface ContainerProps { 
  playlist: string
}

const App: React.FC = () => {
  const [currentTrack, setTrack] = React.useState(emptyTrack);
  const [playlist, setPlaylist] = React.useState('Songs');

  //React.useEffect(() => {console.log(currentTrack)},[currentTrack]);

  return (
    <ApolloProvider client={client}>
      <ThemeProvider theme={theme}>
        <Grid container direction="column">
          <Grid item>
          <AppBar color="primary" position="static">
              <Toolbar>
                Audio Player
              </Toolbar>
            </AppBar>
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
      </ThemeProvider>
    </ApolloProvider>
    )
};

export default App;
