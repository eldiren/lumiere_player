import React from "react";
import AppPlayer from "./components/AppPlayer";
import AppMediaListQuery from "./components/AppMediaListQuery";
import AppPlaylist from "./components/AppPlaylist";
import { emptyMedia } from "./interfaces/media";

import { Grid, Paper } from "@material-ui/core";
import Nav from "./components/Nav";

const App: React.FC = () => {
  const [currentMedia, setMedia] = React.useState(emptyMedia);
  const [playlist, setPlaylist] = React.useState("Songs");

  return (
    <Paper>
      <Grid container direction="column">
        <Grid item>
          <Nav />
        </Grid>
        <Grid item container>
          {<Grid item xs={12} sm={3}>
            <AppPlaylist playlistEvent={setPlaylist}></AppPlaylist>
          </Grid>}
          <Grid item xs={12} sm={9} direction="column">
            <AppPlayer media={currentMedia}></AppPlayer>
            <AppMediaListQuery mediaChange={setMedia} playlist={playlist} />
          </Grid>
        </Grid>
      </Grid>
    </Paper>
  );
};

export default App;
