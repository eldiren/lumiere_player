import { addMediaMutation, getPlaylistsQuery } from "../graphql";
import { useMutation, useQuery } from "@apollo/client";
import { Playlist } from "../interfaces/playlist";
import React from "react";
import { useDropzone } from "react-dropzone";
import * as mmb from "music-metadata-browser";

import {
  Box,
  List,
  ListItem,
  CircularProgress,
  ListItemText,
  Typography,
  makeStyles,
} from "@material-ui/core";
import { Media, MediaInput } from "../interfaces/media";

const useStyles = makeStyles({
  heading: {
    padding: "10px 0px 10px 20px",
    variant: "h5",
  },
  dropzone: {
    backgroundColor: (props: any) =>
      props.isDragActive ? "rgba(150,0,0,.2)" : "",
  },
});

interface ContainerProps {
  playlistEvent: any;
}

const AppPlaylist: React.FC<ContainerProps> = ({ playlistEvent }) => {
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
        uMedia.push({
          size: acceptedFiles[i].size,
          totalTime: metadata.format.duration
            ? Math.floor(metadata.format.duration * 1000)
            : 0,
          bitRate: metadata.format.bitrate ? Math.floor(metadata.format.bitrate / 1000) : 0,
          sampleRate: metadata.format.sampleRate
            ? metadata.format.sampleRate
            : 0,
          artist: metadata.common.artist ? metadata.common.artist : "Unknown",
          albumArtist: metadata.common.albumartist
            ? metadata.common.albumartist
            : "Unknown",
          album: metadata.common.album ? metadata.common.album : "Unknown",
          genre: metadata.common.genre ? metadata.common.genre[0] : "",
          year: metadata.common.year ? metadata.common.year : 0,
          mediaNumber: metadata.common.track.no ? metadata.common.track.no : 0,
          mediaCount: metadata.common.track.of ? metadata.common.track.of : 0,
          name: metadata.common.title ? metadata.common.title : "",
          artworkCount: metadata.common.picture
            ? metadata.common.picture.length
            : 0,
          kind: ((): string => {
            if (acceptedFiles[i].name.endsWith("mp4"))
              return "MPEG-4 video file";
            if (acceptedFiles[i].name.endsWith("mp3")) return "MPEG audio file";
            return "";
          })(),
          mediaType: acceptedFiles[i].type,
          rating: metadata.common.rating
            ? metadata.common.rating[0].rating * 100
            : 0,
          location: "newfiles/" + acceptedFiles[i].name,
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

  const classes = useStyles({ isDragActive });

  return (
    <Box flexDirection="column">
      <List>
        <div className={classes.dropzone} {...getRootProps()}>
          <input {...getInputProps()} />
          <Typography className={classes.heading} variant="h5">
            Library
          </Typography>
          <ListItem divider button onClick={(e) => playlistEvent("Library")}>
            Library
          </ListItem>
          <ListItem divider button onClick={(e) => playlistEvent("Albums")}>
            Albums
          </ListItem>
          <ListItem divider button onClick={(e) => playlistEvent("videos")}>
            Videos
          </ListItem>
        </div>
        <Typography className={classes.heading} variant="h5">
          Playlists
        </Typography>
        {loading ? (
          <CircularProgress />
        ) : data ? (
          data.getPlaylists.map((playlist: Playlist) => {
            return (
              <ListItem
                key={playlist.id}
                divider
                button
                onClick={(e) => playlistEvent(playlist.name)}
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
