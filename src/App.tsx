import React from "react";
import AppPlayer from "./components/AppPlayer";
import AppMediaListQuery from "./components/AppMediaListQuery";
import AppPlaylist from "./components/AppPlaylist";

import {
  Grid,
  Paper,
  useTheme,
  useMediaQuery,
  Tabs,
  Tab,
  AppBar,
  makeStyles,
  Theme,
  createStyles,
} from "@material-ui/core";

import { MusicNote, PlaylistPlay } from "@material-ui/icons";

import Nav from "./components/Nav";
import { emptyPlaylistItem } from "./interfaces/playlist";

const useStyles = makeStyles((theme: Theme) =>
  createStyles({
    root: {
      flexGrow: 1,
    },
    gmmain: {
      position: "relative",
      height: "calc(100vh - 128px)",
      overflow: "hidden",
    },
    gmitem: {
      overflow: "auto",
      height: "100%",
    },
    gmmedia: {
      overflow: "auto",
      height: "80%",
    },
    gmplayer: {
      position: "absolute",
      width: "100%",
      bottom: "0",
      zIndex: 1,
    },
    mtabs: { top: "auto", bottom: 0, zIndex: 2 },
  })
);

const App: React.FC = () => {
  const [currentMedia, setMedia] = React.useState(emptyPlaylistItem);
  const [playlist, setPlaylist] = React.useState("Library");
  const [selectedTab, setSelectedTab] = React.useState(0);
  const [prevMedia, setPrevMedia] = React.useState(false);
  const [nextMedia, setNextMedia] = React.useState(false);

  const theme = useTheme();
  const xsDown = useMediaQuery(theme.breakpoints.down("xs"));
  const classes = useStyles();

  React.useEffect(() => {
    setPrevMedia(false);
    setNextMedia(false);
  }, [currentMedia]);
  return (
    <Paper style={{ height: "100vh" }}>
      <Nav />
      {xsDown ? (
        <>
          <AppBar className={classes.mtabs}>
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

          <Grid className={classes.gmmain} container direction="column">
            <Grid item xs={12} className={classes.gmitem}>
              <Grid
                item
                hidden={selectedTab !== 0}
                xs={12}
                className={classes.gmmedia}
              >
                <AppMediaListQuery
                  mediaChange={setMedia}
                  playlist={playlist}
                  currentMedia={currentMedia}
                  prevEvent={prevMedia}
                  nextEvent={nextMedia}
                />
              </Grid>
            </Grid>
            <Grid
              hidden={selectedTab !== 1}
              item
              xs={12}
              className={classes.gmitem}
            >
              <AppPlaylist playlistEvent={setPlaylist}></AppPlaylist>
            </Grid>

            <div className={classes.gmplayer}>
              <AppPlayer
                media={currentMedia}
                onPrev={setPrevMedia}
                onNext={setNextMedia}
              />
            </div>
          </Grid>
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
            container
            xs={12}
            sm={9}
            direction="row"
            alignItems="flex-end"
            style={{ overflow: "auto", height: "100%" }}
          >
            <Grid item xs={12} style={{ overflow: "auto", height: "60%" }}>
              <AppMediaListQuery
                mediaChange={setMedia}
                playlist={playlist}
                currentMedia={currentMedia}
                prevEvent={prevMedia}
                nextEvent={nextMedia}
              />
            </Grid>
            <Grid item xs={12}>
              <AppPlayer
                media={currentMedia}
                onPrev={setPrevMedia}
                onNext={setNextMedia}
              />
            </Grid>
          </Grid>
        </Grid>
      )}
    </Paper>
  );
};

export default App;
