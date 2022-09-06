import React from "react";
import { useDropzone } from "react-dropzone";
import { createMediaUrlsMutation, getPlaylistsQuery } from "../graphql";
import { useMutation, useQuery } from "urql";
import { usePlaylistState } from "./AppPlaylistContext";
import { Refresh } from "@mui/icons-material";
import { useNavNotificationState } from "./AppStateContext";
import { NavOperationType } from "../interfaces/navnotification";

import {
  CreateMediaUrlsMutationData,
  CreateMediaUrlsMutationVars,
  GetPlaylistsData,
  GetPlaylistsVars,
  Media,
  MediaType,
} from "../interfaces/media";

import {
  Box,
  List,
  ListItem,
  CircularProgress,
  ListItemText,
  Typography,
  styled,
  IconButton,
} from "@mui/material";

const Heading = styled(Typography)(() => ({
  padding: "10px 0px 10px 20px",
  variant: "h5",
}));

interface DropzoneProps {
  isDragActive: boolean;
}

const Dropzone = styled("div", {
  shouldForwardProp: (props) => props !== "isDragActive",
})<DropzoneProps>(({ isDragActive }) => ({
  backgroundColor: isDragActive ? "rgba(150,0,0,.2)" : "",
}));

const AppPlaylist: React.FC = () => {
  const { setPlaylist } = usePlaylistState();
  const { addNavNotification } = useNavNotificationState();
  const [uploadFiles, setUploadFiles] = React.useState<File[]>([]);
  const [{ fetching, data }, refetch] = useQuery<
    GetPlaylistsData,
    GetPlaylistsVars
  >({ query: getPlaylistsQuery });
  const [createMediaUrlsResult, createMediaUrls] = useMutation<
    CreateMediaUrlsMutationData,
    CreateMediaUrlsMutationVars
  >(createMediaUrlsMutation);

  React.useEffect(() => {
    const handleDrop = async () => {
      const filteredUploadFiles = uploadFiles.filter(
        (f) => f.name.endsWith("mp3") || f.name.endsWith("mp4")
      );
      const fileNames: string[] = filteredUploadFiles.map((f) => f.name);

      createMediaUrls({ fileNames }).then((result) => {
        if (result.data) {
          const signedUrls: string[] = result.data.createMediaUrls;

          for (let i in filteredUploadFiles) {
            addNavNotification({
              operation: NavOperationType.Upload,
              note: `Uploading ${filteredUploadFiles[i].name}`,
              file: filteredUploadFiles[i],
              url: signedUrls[i],
            });
          }
        }
      });
    };

    if (uploadFiles.length > 0) handleDrop();
  }, [uploadFiles]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: setUploadFiles,
    noClick: true,
  });

  return (
    <Box flexDirection="column">
      <List>
        <Dropzone {...getRootProps({ isDragActive })}>
          <input {...getInputProps()} />
          <Heading variant="h5">Library</Heading>
          <ListItem
            divider
            button
            onClick={(e) =>
              setPlaylist({
                id: "000000000000000000000000",
                name: "Library",
                mediaType: MediaType.Playlist,
                offsetID: "",
                reset: false,
              })
            }
          >
            Library
          </ListItem>
          <ListItem
            divider
            button
            onClick={(e) =>
              setPlaylist({
                id: "000000000000000000000000",
                name: "Albums",
                mediaType: MediaType.Playlist,
                offsetID: "",
                reset: false,
              })
            }
          >
            Albums
          </ListItem>
          <ListItem
            divider
            button
            onClick={(e) =>
              setPlaylist({
                id: "000000000000000000000000",
                name: "videos",
                mediaType: MediaType.Playlist,
                offsetID: "",
                reset: false,
              })
            }
          >
            Videos
          </ListItem>
        </Dropzone>
        <div style={{ display: "flex", flexDirection: "row" }}>
          <Heading variant="h5">Playlists</Heading>
          <IconButton onClick={() => refetch()}>
            <Refresh />
          </IconButton>
        </div>
        {fetching ? (
          <CircularProgress />
        ) : data ? (
          data.getPlaylists.map((playlist: Media) => {
            return (
              <ListItem
                key={playlist._id}
                divider
                button
                onClick={(e) =>
                  setPlaylist({
                    id: playlist._id,
                    name: playlist.name,
                    mediaType: playlist.mediaType,
                    offsetID: "",
                    reset: false,
                  })
                }
              >
                <ListItemText primary={playlist.name} />
              </ListItem>
            );
          })
        ) : (
          <p>No Playlists</p>
        )}
      </List>
    </Box>
  );
};

export default AppPlaylist;
