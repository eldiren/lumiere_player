import React from "react";
import { useDropzone } from "react-dropzone";
import * as mmb from "music-metadata-browser";
import axios from "axios";
import { styled } from "@mui/system";
import { addMediaMutation, getPlaylistsQuery } from "../graphql";
import { useMutation, useQuery } from "@apollo/client";
import { Media, MediaInput } from "../interfaces/media";
import { usePlaylistState } from "./AppPlaylistContext";

import {
  Box,
  List,
  ListItem,
  CircularProgress,
  ListItemText,
  Typography,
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
  const [uploadFiles, setUploadFiles] = React.useState<File[]>([]);
  const { error, loading, data } = useQuery(getPlaylistsQuery);
  const [addMedia, { loading: addMediaLoading }] = useMutation(
    addMediaMutation,
    {
      update(_, result) {
        const media: Media[] = (result as any).data.addMedia;
        const uploads: Promise<Response>[] = [];
        for (const f of uploadFiles) {
          const httpOptions = {
            method: "PUT",
            headers: {
              "Content-Type": f.type,
            },
            body: f,
          };

          const uploadMatch = media.filter(
            (m) => m.location === "/newfiles/" + f.name
          );

          if (uploadMatch[0]) {
            uploads.push(fetch(uploadMatch[0].uploadUrl, httpOptions));
          } else {
            console.log("Upload fail");
          }
        }

        Promise.all(uploads).then((res) => {
          setUploadFiles([]);
        });
      },
    }
  );

  const onHandleDrop = React.useCallback((acceptedFiles: File[]) => {
    let uMedia: MediaInput[] = [];

    Promise.all(
      acceptedFiles
        .filter((f) => f.name.endsWith("mp3") || f.name.endsWith("mp4"))
        .map((f) => {
          return mmb.parseBlob(f);
        })
    ).then((res) => {
      res.forEach((metadata, i) => {
        let metadataInput = [];

        if (metadata.format.duration)
          metadataInput.push({
            name: "totalTime",
            value: Math.floor(metadata.format.duration * 1000),
          });
        if (metadata.format.bitrate)
          metadataInput.push({
            name: "bitrate",
            value: Math.floor(metadata.format.bitrate / 1000),
          });
        if (metadata.format.sampleRate)
          metadataInput.push({
            name: "sampleRate",
            value: metadata.format.sampleRate,
          });
        if (metadata.common.artist)
          metadataInput.push({
            name: "artist",
            value: metadata.common.artist,
          });
        if (metadata.common.album)
          metadataInput.push({
            name: "albumArtist",
            value: metadata.common.albumartist,
          });
        if (metadata.common.album)
          metadataInput.push({ name: "album", value: metadata.common.album });
        if (metadata.common.genre)
          metadataInput.push({
            name: "genre",
            value: metadata.common.genre[0],
          });
        if (metadata.common.year)
          metadataInput.push({ name: "year", value: metadata.common.year });
        if (metadata.common.track.no)
          metadataInput.push({
            name: "mediaNumber",
            value: metadata.common.track.no,
          });
        if (metadata.common.track.of)
          metadataInput.push({
            name: "mediaCount",
            value: metadata.common.track.of,
          });
        if (metadata.common.title)
          metadataInput.push({ name: "name", value: metadata.common.title });
        if (metadata.common.picture)
          metadataInput.push({
            name: "artworkCount",
            value: metadata.common.picture.length,
          });
        metadataInput.push({
          name: "mediatype",
          value: acceptedFiles[i].type,
        });
        metadataInput.push({
          name: "size",
          value: acceptedFiles[i].size,
        });
        metadataInput.push({
          name: "location",
          value: "/newfiles/" + acceptedFiles[i].name,
        });

        metadataInput.push({
          name: "kind",
          value: ((): string => {
            if (acceptedFiles[i].name.endsWith("mp4"))
              return "MPEG-4 video file";
            if (acceptedFiles[i].name.endsWith("mp3")) return "MPEG audio file";
            return "";
          })(),
        });

        uMedia.push({
          name: metadata.common.title ? metadata.common.title : "",
          parents: [],
          tags: [],
          smart: false,
          smartQuery: "",
          metadata: JSON.parse(JSON.stringify(metadataInput)),
          mediaType: ((): number => {
            if (acceptedFiles[i].name.endsWith("mp4")) return 1;
            if (acceptedFiles[i].name.endsWith("mp3")) return 0;
            return 0;
          })(),
          rating: metadata.common.rating
            ? metadata.common.rating[0].rating * 100
            : 0,
        });
      });

      setUploadFiles(acceptedFiles);
      addMedia({ variables: { media: uMedia } });
    });
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: onHandleDrop,
    noClick: true,
  });

  return (
    <Box flexDirection="column">
      <List>
        <Dropzone {...getRootProps({isDragActive})}>
          <input {...getInputProps()} />
          <Heading variant="h5">Library</Heading>
          <ListItem
            divider
            button
            onClick={(e) => setPlaylist({ name: "Library", type: 2 })}
          >
            Library
          </ListItem>
          <ListItem
            divider
            button
            onClick={(e) => setPlaylist({ name: "Albums", type: 2 })}
          >
            Albums
          </ListItem>
          <ListItem
            divider
            button
            onClick={(e) => setPlaylist({ name: "videos", type: 2 })}
          >
            Videos
          </ListItem>
        </Dropzone>
        <Heading variant="h5">Playlists</Heading>
        {loading ? (
          <CircularProgress />
        ) : data ? (
          data.getPlaylists.map((playlist: Media) => {
            return (
              <ListItem
                key={playlist.id}
                divider
                button
                onClick={(e) =>
                  setPlaylist({ name: playlist.name, type: playlist.mediaType })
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
