import React from "react";
import AppPlayer from "./components/AppPlayer";
import AppMediaListQuery from "./components/AppMediaListQuery";
import AppPlaylist from "./components/AppPlaylist";
import AppCtrls from "./components/AppCtrls";
import { makeStyles } from "@mui/styles";

import {
  Paper,
  useTheme,
  useMediaQuery,
  Tabs,
  Tab,
  Theme,
} from "@mui/material";

import { MusicNote, PlayArrow, PlaylistPlay } from "@mui/icons-material";

import Nav from "./components/Nav";

const useStyles = makeStyles((theme: Theme) => {
  const navHeight = 68;
  const playerHeight = 114;
  return {
    appMain: {
      display: "grid",
      height: "100vh",
      gridTemplateRows: "repeat(2, auto)",
      overflow: "hidden",
    },
    nav: {
      height: `${navHeight}px`,
    },
    mobileMain: {
      display: "grid",
      height: "100%",
      overflow: "hidden",
      gridAutoRows: `calc((100vh - ${navHeight}px) - 72px) 72px`,
    },
    mobileMediaList: {
      overflowY: "scroll",
    },
    mobileTabs: {},
    mobilePlaylist: {
      display: (props: any) => (props.selectedTab === 1 ? "block" : "none"),
      overflowY: "scroll",
    },
    mobileMedia: {
      display: (props: any) => (props.selectedTab === 0 ? "grid" : "none"),
      overflow: "hidden",
    },
    mobilePlayer: {
      display: (props: any) => (props.selectedTab === 2 ? "block" : "none"),
      overflow: "hidden",
    },
    webMain: {
      display: "grid",
      height: "100%",
      gridTemplateColumns: "1fr 3fr",
    },
    lsection: {
      display: "grid",
      height: `calc(100vh - ${navHeight}px)`,
    },
    webPlaylist: {
      overflowY: "scroll",
    },
    webMedia: {
      overflowY: "scroll",
    },
    rSection: {
      display: "grid",
      height: `calc(100vh - ${navHeight}px)`,
    },
  };
});

const App: React.FC = () => {
  const [selectedTab, setSelectedTab] = React.useState(0);

  const theme = useTheme();
  const xsDown = useMediaQuery(theme.breakpoints.down("xs"));
  const classes = useStyles({ xsDown, selectedTab });

  return (
    <Paper style={{ height: "100vh", overflow: "hidden" }}>
      <div className={classes.appMain}>
        <div className={classes.nav}>
          <Nav />
        </div>
        {xsDown ? (
          <>
            <div className={classes.mobileMain}>
              <div className={classes.mobileMedia}>
                <div className={classes.mobileMediaList}>
                  <AppMediaListQuery />
                </div>
                <div>
                  <AppCtrls />
                </div>
              </div>
              <div className={classes.mobilePlaylist}>
                <AppPlaylist />
              </div>
              <div className={classes.mobilePlayer}>
                <AppPlayer />
              </div>
              <div className={classes.mobileTabs}>
                <Tabs
                  centered
                  variant="fullWidth"
                  value={selectedTab}
                  onChange={(_, newValue: number) => setSelectedTab(newValue)}
                >
                  <Tab label="Media" icon={<MusicNote />} id="playing" />
                  <Tab label="Playlist" icon={<PlaylistPlay />} id="playlist" />
                  <Tab label="Player" icon={<PlayArrow />} id="play" />
                </Tabs>
              </div>
            </div>
          </>
        ) : (
          <div className={classes.webMain}>
            <section className={classes.lsection}>
              <div className={classes.webPlaylist}>
                <AppPlaylist />
              </div>
              <div>
                <AppPlayer />
              </div>
            </section>
            <section className={classes.rSection}>
              <div className={classes.webMedia}>
                <AppMediaListQuery />
              </div>
              <div>
                <AppCtrls />
              </div>
            </section>
          </div>
        )}
      </div>
    </Paper>
  );
};

export default App;
