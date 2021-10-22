import React from "react";
import AppPlayer from "./components/AppPlayer";
import AppMediaListQuery from "./components/AppMediaListQuery";
import AppPlaylist from "./components/AppPlaylist";

import {
  Paper,
  useTheme,
  useMediaQuery,
  Tabs,
  Tab,
  makeStyles,
  Theme,
} from "@material-ui/core";

import { MusicNote, PlaylistPlay } from "@material-ui/icons";

import Nav from "./components/Nav";
import { emptyPlaylistItem } from "./interfaces/playlist";

const useStyles = makeStyles((theme: Theme) => {
  const navHeight = 68;
  const playerHeight = 114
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
      display: (props: any) => (props.selectedTab == 1 ? "block" : "none"),
      overflowY: "scroll",
    },
    mobileMedia: {
      display: (props: any) => (props.selectedTab == 0 ? "grid" : "none"),
      overflow: "hidden",
    },
    webMain: {
      display: "grid",
      height: "100%",
      gridTemplateColumns: "1fr 3fr",
    },
    webPlaylist: {
      height: `calc(100vh - ${navHeight}px)`,
      overflowY: "scroll",
    },
    webMedia: {
      overflowY: "scroll",
    },
    rSection: {
      display: "grid",
      height: `calc(100vh - ${navHeight}px)`,
      gridTemplateRows: `1fr ${playerHeight}px`,
    },
  };
});

const App: React.FC = () => {
  const [currentMedia, setMedia] = React.useState(emptyPlaylistItem);
  const [playlist, setPlaylist] = React.useState("Library");
  const [selectedTab, setSelectedTab] = React.useState(0);
  const [prevMedia, setPrevMedia] = React.useState(false);
  const [nextMedia, setNextMedia] = React.useState(false);

  const theme = useTheme();
  const xsDown = useMediaQuery(theme.breakpoints.down("xs"));
  const classes = useStyles({ xsDown, selectedTab });

  React.useEffect(() => {
    setPrevMedia(false);
    setNextMedia(false);
  }, [currentMedia]);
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
                  <AppMediaListQuery
                    mediaChange={setMedia}
                    playlist={playlist}
                    currentMedia={currentMedia}
                    prevEvent={prevMedia}
                    nextEvent={nextMedia}
                  />
                </div>
                <div>
                  <AppPlayer
                    media={currentMedia}
                    onPrev={setPrevMedia}
                    onNext={setNextMedia}
                  />
                </div>
              </div>
              <div className={classes.mobilePlaylist}>
                <AppPlaylist playlistEvent={setPlaylist}></AppPlaylist>
              </div>

              <div className={classes.mobileTabs}>
                <Tabs
                  centered
                  variant="fullWidth"
                  value={selectedTab}
                  onChange={(_, newValue: number) => setSelectedTab(newValue)}
                >
                  <Tab label="Playing" icon={<MusicNote />} id="playing" />
                  <Tab label="Playlist" icon={<PlaylistPlay />} id="playlist" />
                </Tabs>
              </div>
            </div>
          </>
        ) : (
          <div className={classes.webMain}>
            <div className={classes.webPlaylist}>
              <AppPlaylist playlistEvent={setPlaylist}></AppPlaylist>
            </div>
            <div className={classes.rSection}>
              <div className={classes.webMedia}>
                <AppMediaListQuery
                  mediaChange={setMedia}
                  playlist={playlist}
                  currentMedia={currentMedia}
                  prevEvent={prevMedia}
                  nextEvent={nextMedia}
                />
              </div>
              <div>
                <AppPlayer
                  media={currentMedia}
                  onPrev={setPrevMedia}
                  onNext={setNextMedia}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </Paper>
  );
};

export default App;
