import React from "react";
import { Help, Search } from "@mui/icons-material";
import { getSearchResultsQuery } from "../graphql";
import { useLazyQuery } from "@apollo/client";

import {
  Avatar,
  CircularProgress,
  ClickAwayListener,
  List,
  ListItemButton,
  ListItemAvatar,
  ListItemText,
  Popper,
  TextField,
  Typography,
  styled
} from "@mui/material";

import { Media } from "../interfaces/media";
import { useMediaState } from "./AppStateContext";
import { usePlaylistState } from "./AppPlaylistContext";

const MainContainer = styled("nav")(({ theme }) => ({
  display: "grid",
  gridTemplateColumns: "repeat(2, auto)",
  padding: "10px",
  alignItems: "center",
  backgroundColor: theme.palette.primary.main,
}));

const SearchContainer = styled("div")(({ theme }) => ({
  display: "flex",
  alignItems: "flex-end",
  justifyContent: "flex-end",
}));

const Nav: React.FC = () => {
  const { getMedia } = useMediaState();
  const { setPlaylist } = usePlaylistState();
  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);

  function handleClose() {
    setAnchorEl(null);
  }

  const [getSearchResults, { loading, data }] = useLazyQuery(
    getSearchResultsQuery,
    {
      fetchPolicy: "network-only",
    }
  );

  function searchMedia(e: any) {
    const { value } = e.target;

    if (!anchorEl) setAnchorEl(e.currentTarget);

    getSearchResults({
      variables: { query: value, limit: 10 },
    });
  }

  return (
    <MainContainer>
      <Typography>Lumiere Player</Typography>

      <SearchContainer>
        <div>
          <Search />
        </div>
        <TextField onChange={searchMedia} style={{ width: 200 }} />
      </SearchContainer>
      <Popper open={open} anchorEl={anchorEl} placement="bottom-start">
        <ClickAwayListener onClickAway={handleClose}>
          <div
            style={{
              backgroundColor: "#333",
              height: "30vh",
              overflowY: "scroll",
            }}
          >
            <List>
              {loading ? <CircularProgress /> : null}
              {data
                ? data.search.map((res: Media) => {
                    return (
                      <ListItemButton
                        key={res.id}
                        divider
                        onClick={() => {
                          switch (res.mediaType) {
                            case 0:
                            case 1:
                              getMedia(res.id);
                              break;
                            case 2:
                            case 3:
                              setPlaylist({
                                id: res.id,
                                name: res.name,
                                mediaType: res.mediaType,
                                offset: 0,
                              });
                              break;
                          }
                        }}
                      >
                        <ListItemAvatar>
                          <Avatar variant="square">
                            <Help />
                          </Avatar>
                        </ListItemAvatar>
                        <ListItemText
                          primary={res.name}
                          secondary={(() => {
                            let artist = res.metadata.find(
                              (e: any) => e.name === "artist"
                            )?.value;
                            artist = artist ? artist + " - " : "";
                            return `${artist}${
                              {
                                0: "Track",
                                1: "Video",
                                2: "Collection",
                                3: "Album",
                              }[res.mediaType]
                            }`;
                          })()}
                        />
                      </ListItemButton>
                    );
                  })
                : null}
            </List>
          </div>
        </ClickAwayListener>
      </Popper>
    </MainContainer>
  );
};

export default Nav;
