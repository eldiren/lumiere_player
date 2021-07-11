import React from "react";
import AppPlayer from "./components/AppPlayer";
import AppMediaListQuery from "./components/AppMediaListQuery";
import AppPlaylist from "./components/AppPlaylist";
import { emptyMedia } from "./interfaces/media";

import {
  Grid,
  Paper,
  useTheme,
  useMediaQuery,
  Tabs,
  Tab,
  AppBar,
  Toolbar,
} from "@material-ui/core";

import { MusicNote, PlaylistPlay } from "@material-ui/icons";

import Nav from "./components/Nav";

const App: React.FC = () => {
  const [currentMedia, setMedia] = React.useState(emptyMedia);
  const [playlist, setPlaylist] = React.useState("Library");
  const [selectedTab, setSelectedTab] = React.useState(0);

  const theme = useTheme();
  const xsDown = useMediaQuery(theme.breakpoints.down("xs"));

  return (
    <Paper>
      <Nav />
      <Grid container direction="column">
        {xsDown ? (
          <>
            <Grid item container style={{ height: "100vh - 72px" }}>
              <Grid
                hidden={selectedTab !== 0}
                item
                xs={12}
                direction="column"
                style={{ overflow: "auto", height: "100%" }}
              >
                <Grid item style={{ overflow: "auto", height: "60%" }}>
                  <AppMediaListQuery
                    mediaChange={setMedia}
                    playlist={playlist}
                  />
                </Grid>
                <Grid
                  item
                  style={{ height:"100%", display: "flex", justifyContent: "flex-end" }}
                >
                  <AppPlayer media={currentMedia}></AppPlayer>
                </Grid>
              </Grid>
              <Grid
                hidden={selectedTab !== 1}
                item
                xs={12}
                style={{ overflow: "auto", height: "100%" }}
              >
                <AppPlaylist playlistEvent={setPlaylist}></AppPlaylist>
              </Grid>
            </Grid>
            <AppBar style={{top: "auto", bottom: 0}}>
              <Tabs
                centered
                variant="fullWidth"
                value={selectedTab}
                onChange={(_, newValue: number) => setSelectedTab(newValue)}
              >
                <Tab label="Playing" icon={<MusicNote />} id="playing" />
                <Tab label="Playlist" icon={<PlaylistPlay />} id="playlist" />
              </Tabs>
            </AppBar>
            <Toolbar/>
          </>
        ) : (
          <Grid item container style={{ height: "90vh" }}>
            <Grid
              item
              xs={12}
              sm={3}
              style={{ overflow: "auto", height: "100%" }}
            >
              <AppPlaylist playlistEvent={setPlaylist}></AppPlaylist>
            </Grid>
            <Grid
              item
              xs={12}
              sm={9}
              direction="column"
              style={{ overflow: "auto", height: "100%" }}
            >
              <Grid item style={{ overflow: "auto", height: "60%" }}>
                <AppMediaListQuery mediaChange={setMedia} playlist={playlist} />
              </Grid>
              <Grid item>
                <AppPlayer media={currentMedia}></AppPlayer>
              </Grid>
            </Grid>
          </Grid>
        )}
      </Grid>
    </Paper>
  );
};

export default App;
