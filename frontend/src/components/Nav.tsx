import React from "react";
import { useQuery, useMutation, useClient } from "urql";
import { useNavNotificationState } from "./AppStateContext";
import { usePlaylistState } from "./AppPlaylistContext";
import debounce from "../utils/debounce";
import { getCollections, getMedia } from "../utils/state";
import DefaultProfile from "../assets/img/default.png";
import { useUserState } from "./UserStateContext";
import { Waypoint } from "react-waypoint";

import {
  addMediaFromFolderMutation,
  addPlaylistMutation,
  getSearchResultsQuery,
} from "../graphql";

import {
  ChevronLeft,
  ChevronRight,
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
  ListItem,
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
  gridTemplateColumns: "repeat(3, auto)",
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

const NotificationContainer = styled("div")(() => ({
  display: "flex",
  flexDirection: "row",
}));

const SearchListContainer = styled("div")(() => ({
  width: "55vw",
  height: "45vh",
}));

const Nav: React.FC = () => {
  const client = useClient();
  const { setPlaylist } = usePlaylistState();
  const { currentUser } = useUserState();
  const { navNotifications } = useNavNotificationState();
  const [currentNotification, setCurrentNotification] = React.useState(0);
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
  const [searchOffset, setSearchOffset] = React.useState(0);
  const playlistAddOpen = Boolean(playlistAddAnchorEl);
  const mediaFolderAddOpen = Boolean(mediaFolderAddAnchorEl);
  const [, addPlaylist] = useMutation<
    AddPlaylistMutationData,
    AddPlaylistMutationVars
  >(addPlaylistMutation);
  const [, addMediaFromFolder] = useMutation<
    AddMediaFromFolderMutationData,
    AddMediaFromFolderMutationVars
  >(addMediaFromFolderMutation);

  const [{ data, fetching, stale }] = useQuery<
    GetSearchResultsQueryData,
    GetSearchResultsQueryVars
  >({
    query: getSearchResultsQuery,
    variables: { query: searchQuery, limit: 10, offset: searchOffset },
  });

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
    }).then((res) => {
      if (res.data) {
        getCollections(client);
      }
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
        <div style={{ display: "flex", gap: "5px", flexDirection: "row" }}>
          <img
            style={{ width: "30px", height: "30px" }}
            src={
              currentUser.profileimg ? currentUser.profileimg : DefaultProfile
            }
          />
          <Typography>{currentUser.username}</Typography>
        </div>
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
      {navNotifications.length > 0 ? (
        <NotificationContainer>
          <IconButton
            onClick={() => {
              if (currentNotification - 1 < 0)
                setCurrentNotification(navNotifications.length - 1);
              else setCurrentNotification(currentNotification - 1);
            }}
          >
            <ChevronLeft />
          </IconButton>
          {navNotifications[currentNotification]}
          <IconButton
            onClick={() => {
              if (currentNotification + 1 > navNotifications.length - 1)
                setCurrentNotification(0);
              else setCurrentNotification(currentNotification + 1);
            }}
          >
            <ChevronRight />
          </IconButton>
        </NotificationContainer>
      ) : (
        <div></div>
      )}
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
            <SearchListContainer>
              <List>
                {data ? (
                  data.search.length > 0 ? (
                    data.search.map((res) => {
                      return (
                        <ListItemButton
                          key={res._id}
                          divider
                          onClick={() => {
                            switch (res.mediaType) {
                              case MediaType.AudioTrack:
                              case MediaType.VideoTrack:
                                getMedia(client, res._id);
                                break;
                              case MediaType.Playlist:
                              case MediaType.Album:
                              case MediaType.Collection:
                                setPlaylist({
                                  id: res._id,
                                  name: res.name,
                                  mediaType: res.mediaType,
                                  offsetID: "",
                                  reset: false,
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
                  ) : (
                    <Typography>No results</Typography>
                  )
                ) : (
                  <Typography>Type into search</Typography>
                )}
                {fetching || stale ? (
                  <CircularProgress />
                ) : (
                  <Waypoint
                    onEnter={() => {
                      setSearchOffset(data ? data.search.length : 0);
                    }}
                  />
                )}
              </List>
            </SearchListContainer>
          </div>
        </ClickAwayListener>
      </Popper>
    </MainContainer>
  );
};

export default Nav;
