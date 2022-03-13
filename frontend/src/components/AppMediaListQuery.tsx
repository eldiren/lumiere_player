import React from "react";
import { getPlaylistMediaQuery } from "../graphql";
import { useLazyQuery } from "@apollo/client";

import { Box, List, CircularProgress, Typography } from "@mui/material";
import AppMediaList from "./AppMediaList";
import {
  GetPlaylistMediaData,
  GetPlaylistMediaVars,
  Media,
} from "../interfaces/media";
import { useMediaState } from "./AppStateContext";
import { usePlaylistState } from "./AppPlaylistContext";

interface ContainerProps {
  style?: any;
}

const AppMediaListQuery: React.FC<ContainerProps> = ({ style }) => {
  const { playlist } = usePlaylistState();
  const { getMedia, currentMedia, togglePrevMedia, toggleNextMedia } =
    useMediaState();

  const [getPlaylistMedia, { loading, data, fetchMore, networkStatus }] =
    useLazyQuery<GetPlaylistMediaData, GetPlaylistMediaVars>(
      getPlaylistMediaQuery
    );

  React.useEffect(() => {
    getPlaylistMedia({
      variables: {
        playlist: {
          id: playlist.id,
          name: playlist.name,
          mediaType: playlist.mediaType,
        },
        limit: 10,
        offset: playlist.offset,
      },
    });
  }, []);

  React.useEffect(() => {
    getPlaylistMedia({
      variables: {
        playlist: {
          id: playlist.id,
          name: playlist.name,
          mediaType: playlist.mediaType,
        },
        limit: 10,
        offset: playlist.offset,
      },
    });
  }, [playlist]);

  React.useEffect(() => {
    if (data) {
      if (togglePrevMedia) {
        const mIdx = data.getPlaylistMedia.findIndex(
          (e: Media) => e.id === currentMedia.id
        );
        if (mIdx > 0) {
          const prevMedia: Media = data.getPlaylistMedia[mIdx - 1];
          if (prevMedia) getMedia(prevMedia.id);
        }
      }

      if (toggleNextMedia) {
        const mIdx = data.getPlaylistMedia.findIndex(
          (e: Media) => e.id === currentMedia.id
        );
        if (mIdx < data.getPlaylistMedia.length) {
          const nextMedia: Media = data.getPlaylistMedia[mIdx + 1];
          if (nextMedia) getMedia(nextMedia.id);
        }
      }
    }
  }, [togglePrevMedia, toggleNextMedia]);

  return (
    <>
      <Typography variant="h5">{playlist.name}</Typography>
      <Box style={style} flexDirection="column">
        <List>
          {loading || networkStatus === 4 ? (
            <CircularProgress />
          ) : data ? (
            <AppMediaList
              playlist={playlist}
              media={data.getPlaylistMedia || []}
              onLoadMore={() => {
                const lastItemParent = data.getPlaylistMedia
                  .slice(-1)[0]
                  .parents.filter((p) => p.parent.id === playlist.id)[0];

                fetchMore({
                  variables: {
                    playlist: {
                      id: playlist.id,
                      name: playlist.name,
                      mediaType: playlist.mediaType,
                    },
                    limit: 10,
                    offset: lastItemParent
                      ? lastItemParent.order
                      : data.getPlaylistMedia.length,
                  },
                });
              }}
            />
          ) : (
            <p>No Media</p>
          )}
        </List>
      </Box>
    </>
  );
};

export default AppMediaListQuery;
