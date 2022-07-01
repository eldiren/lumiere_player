import React from "react";
import { useMediaState } from "./AppStateContext";
import { useQuery, useMutation } from "urql";
import { usePlaylistState } from "./AppPlaylistContext";
import debounce from "../utils/debounce";

import {
  addMediaFromFolderMutation,
  addPlaylistMutation,
  getSearchResultsQuery,
} from "../graphql";

import {
  Help,
  PermMedia,
  PlaylistAdd,
  Search,
} from "@mui/icons-material";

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
  IconButton,
  Popover,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Button,
  styled,
  Tooltip,
} from "@mui/material";

import {
  AddMediaFromFolderMutationData,
  AddMediaFromFolderMutationVars,
  AddPlaylistMutationData,
  AddPlaylistMutationVars,
  GetSearchResultsQueryData,
  GetSearchResultsQueryVars,
  MediaType,
} from "../interfaces/media";

const MainContainer = styled("nav")(({ theme }) => ({
  display: "grid",
  gridTemplateColumns: "repeat(2, auto)",
  padding: "10px",
  alignItems: "center",
  backgroundColor: theme.palette.primary.main,
}));

const LogoContainer = styled("div")(() => ({
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
}));

const SearchContainer = styled("div")(() => ({
  display: "flex",
  alignItems: "flex-end",
  justifyContent: "flex-end",
}));

const Nav: React.FC = () => {
  const { getMedia } = useMediaState();
  const { setPlaylist } = usePlaylistState();
  const [searchAnchorEl, setSearchAnchorEl] =
    React.useState<null | HTMLElement>(null);
  const [playlistType, setPlaylistType] = React.useState(2);
  const [playlistName, setPlaylistName] = React.useState("");
  const [folderLocation, setFolderLocation] = React.useState("");
  const [playlistAddAnchorEl, setPlaylistAddAnchorEl] =
    React.useState<HTMLButtonElement | null>(null);
  const [mediaFolderAddAnchorEl, setMediaFolderAddAnchorEl] =
    React.useState<HTMLButtonElement | null>(null);
  const searchOpen = Boolean(searchAnchorEl);
  const [searchQuery, setSearchQuery] = React.useState("");
  const playlistAddOpen = Boolean(playlistAddAnchorEl);
  const mediaFolderAddOpen = Boolean(mediaFolderAddAnchorEl);
  const [addPlaylistResult, addPlaylist] = useMutation<
    AddPlaylistMutationData,
    AddPlaylistMutationVars
  >(addPlaylistMutation);
  const [addMediaFromFolderResult, addMediaFromFolder] = useMutation<
    AddMediaFromFolderMutationData,
    AddMediaFromFolderMutationVars
  >(addMediaFromFolderMutation);

  const [{ data, fetching }, getSearchResults] = useQuery<
    GetSearchResultsQueryData,
    GetSearchResultsQueryVars
  >({
    query: getSearchResultsQuery,
    variables: { query: searchQuery, limit: 10 },
    requestPolicy: "network-only",
    pause: true,
  });

  React.useEffect(() => {
    getSearchResults({
      variables: { query: searchQuery, limit: 10 },
      requestPolicy: "network-only",
    });
  }, [searchQuery]);

  const searchMediaCall = (e: any) => {
    setSearchQuery(e.target.value);
  };

  const searchMedia = React.useCallback(debounce(searchMediaCall), []);

  const handleOpenSearch = (e: any) => {
    if (!searchAnchorEl) setSearchAnchorEl(e.currentTarget);
  };

  const handleAddPlaylist = () => {
    setPlaylistAddAnchorEl(null);
    addPlaylist({
      name: playlistName,
      type: playlistType,
    });
  };

  const handleAddMediaFolder = () => {
    setMediaFolderAddAnchorEl(null);
    addMediaFromFolder({
      folder: folderLocation,
    });
  };

  return (
    <MainContainer>
      <LogoContainer>
        <Typography>Lumiere Player</Typography>
        <Tooltip title="Add Playlist or Collection">
          <IconButton
            onClick={(e) => {
              setPlaylistAddAnchorEl(e.currentTarget);
            }}
          >
            <PlaylistAdd />
          </IconButton>
        </Tooltip>
        <Popover
          onClose={() => setPlaylistAddAnchorEl(null)}
          open={playlistAddOpen}
          anchorEl={playlistAddAnchorEl}
        >
          <div style={{ padding: "10px" }}>
            <FormControl fullWidth>
              <InputLabel id="playlistType">Type</InputLabel>
              <Select
                labelId="playlistType"
                id="playlistTypeSelect"
                value={playlistType}
                label="Type"
                onChange={(e) => setPlaylistType(Number(e.target.value))}
              >
                <MenuItem value={2}>Playlist</MenuItem>
                <MenuItem value={4}>Collection</MenuItem>
              </Select>
            </FormControl>
            <TextField
              fullWidth
              name="playlistName"
              label="Name"
              onChange={(e: any) => setPlaylistName(e.target.value)}
            />
            <Button
              variant="contained"
              style={{ marginTop: "5px" }}
              onClick={handleAddPlaylist}
            >
              Add
            </Button>
          </div>
        </Popover>
        <Tooltip title="Add Media from folder">
          <IconButton
            onClick={(e) => {
              setMediaFolderAddAnchorEl(e.currentTarget);
            }}
          >
            <PermMedia />
          </IconButton>
        </Tooltip>
        <Popover
          onClose={() => setMediaFolderAddAnchorEl(null)}
          open={mediaFolderAddOpen}
          anchorEl={mediaFolderAddAnchorEl}
        >
          <div style={{ padding: "10px" }}>
            <TextField
              fullWidth
              name="folderLocation"
              label="Folder"
              onChange={(e: any) => setFolderLocation(e.target.value)}
            />
            <Button
              variant="contained"
              style={{ marginTop: "5px" }}
              onClick={handleAddMediaFolder}
            >
              Add
            </Button>
          </div>
        </Popover>
      </LogoContainer>
      <SearchContainer>
        <div>
          <Search />
        </div>
        <TextField
          onClick={handleOpenSearch}
          onChange={searchMedia}
          style={{ width: 200 }}
        />
      </SearchContainer>
      <Popper
        open={searchOpen}
        anchorEl={searchAnchorEl}
        placement="bottom-start"
        style={{ zIndex: 2 }}
      >
        <ClickAwayListener onClickAway={() => setSearchAnchorEl(null)}>
          <div
            style={{
              backgroundColor: "#333",
              height: "30vh",
              overflowY: "scroll",
            }}
          >
            <List>
              {fetching ? (
                <CircularProgress />
              ) : data ? (
                data.search.map((res) => {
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
                              offsetID: "",
                            });
                            break;
                        }

                        setSearchAnchorEl(null);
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
                              [MediaType.AudioTrack]: "Track",
                              [MediaType.VideoTrack]: "Video",
                              [MediaType.Playlist]: "Playlist",
                              [MediaType.Album]: "Album",
                              [MediaType.Collection]: "Collection",
                            }[res.mediaType]
                          }`;
                        })()}
                      />
                    </ListItemButton>
                  );
                })
              ) : null}
            </List>
          </div>
        </ClickAwayListener>
      </Popper>
    </MainContainer>
  );
};

export default Nav;
