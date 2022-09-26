import React from "react";
import AppPlayer from "./components/AppPlayer";
import AppMediaList from "./components/AppMediaList";
import AppPlaylist from "./components/AppPlaylist";
import AppCtrls from "./components/AppCtrls";
import Nav from "./components/Nav";
import AppMediaEditDialog from "./components/AppMediaEditDialog";
import { useMediaState } from "./components/AppStateContext";

import {
  useTheme,
  Paper,
  useMediaQuery,
  Tabs,
  Tab,
  styled,
} from "@mui/material";
import { MusicNote, PlayArrow, PlaylistPlay } from "@mui/icons-material";

interface ComponentProps {
  selectedTab: number;
}

const navHeight = 60;
const playerHeight = 114;
const AppMain = styled("div")(() => ({
  display: "grid",
  height: "100vh",
  gridTemplateRows: "repeat(2, auto)",
  overflow: "hidden",
}));

const NavContainer = styled("div")(() => ({
  height: `${navHeight}px`,
}));

const MobileMain = styled("div")(() => ({
  display: "grid",
  height: "100%",
  overflow: "hidden",
  gridAutoRows: `calc((100vh - ${navHeight}px) - 72px) 72px`,
}));

const MobileMediaList = styled("div")(() => ({
  overflowY: "scroll",
}));

const MobilePlaylist = styled("div", {
  shouldForwardProp: (props) => props !== "selectedTab",
})<ComponentProps>(({ selectedTab }) => ({
  display: selectedTab === 1 ? "block" : "none",
  overflowY: "scroll",
}));

const MobileMedia = styled("div", {
  shouldForwardProp: (props) => props !== "selectedTab",
})<ComponentProps>(({ selectedTab }) => ({
  display: selectedTab === 0 ? "grid" : "none",
  overflow: "hidden",
}));

const MobilePlayer = styled("div", {
  shouldForwardProp: () => true,
})<ComponentProps>(({ selectedTab }) => ({
  display: selectedTab === 2 ? "block" : "none",
  overflow: "hidden",
}));

const WebMain = styled("div")(() => ({
  display: "grid",
  height: "100%",
  gridTemplateColumns: "1fr 3fr",
}));

const LeftSection = styled("section")(() => ({
  display: "grid",
  height: `calc(100vh - ${navHeight}px)`,
}));

const WebPlaylist = styled("div")(() => ({
  overflowY: "scroll",
}));

const WebMedia = styled("div")(() => ({
  overflowY: "scroll",
}));

const RightSection = styled("section")(() => ({
  display: "grid",
  height: `calc(100vh - ${navHeight}px)`,
}));

const App: React.FC = () => {
  const [selectedTab, setSelectedTab] = React.useState(0);
  const { openInfo, setOpenInfo, collections } = useMediaState();

  const theme = useTheme();
  const xsDown = useMediaQuery(theme.breakpoints.down("sm"));

  return (
    <Paper style={{ height: "100vh", overflow: "hidden" }}>
      <AppMediaEditDialog
        collections={collections}
        //collections={[emptyMedia]}
        open={openInfo}
        close={() => setOpenInfo(false)}
      />
      <AppMain>
        <NavContainer>
          <Nav />
        </NavContainer>
        {xsDown ? (
          <>
            <MobileMain>
              <MobileMedia selectedTab={selectedTab}>
                <MobileMediaList>
                  <AppMediaList />
                </MobileMediaList>
                <div>
                  <AppCtrls />
                </div>
              </MobileMedia>
              <MobilePlaylist selectedTab={selectedTab}>
                <AppPlaylist />
              </MobilePlaylist>
              <MobilePlayer selectedTab={selectedTab}>
                <AppPlayer />
              </MobilePlayer>
              <div>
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
            </MobileMain>
          </>
        ) : (
          <WebMain>
            <LeftSection>
              <WebPlaylist>
                <AppPlaylist />
              </WebPlaylist>
              <div>
                <AppPlayer />
              </div>
            </LeftSection>
            <RightSection>
              <WebMedia>
                <AppMediaList />
              </WebMedia>
              <div>
                <AppCtrls />
              </div>
            </RightSection>
          </WebMain>
        )}
      </AppMain>
    </Paper>
  );
};

export default App;
