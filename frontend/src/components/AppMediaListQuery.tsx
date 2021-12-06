import React from "react";
import { getPlaylistMediaQuery } from "../graphql";
import { useQuery } from "@apollo/client";

import { Box, List, CircularProgress, Typography } from "@material-ui/core";
import AppMediaList from "./AppMediaList";
import { Media } from "../interfaces/media";
import { useMediaState } from "./AppStateContext";
import { usePlaylistState } from "./AppPlaylistContext";

interface ContainerProps {
  style?: any;
}

const AppMediaListQuery: React.FC<ContainerProps> = ({ style }) => {
  const { playlist } = usePlaylistState();
  const { setCurrentMedia, currentMedia, togglePrevMedia, toggleNextMedia } =
    useMediaState();

  const { error, loading, data, fetchMore } = useQuery(getPlaylistMediaQuery, {
    variables: { playlist, limit: 10, offset: 0 },
  });

  React.useEffect(() => {
    if (togglePrevMedia) {
      const mIdx = data.getPlaylistMedia.findIndex(
        (e: Media) => e.id === currentMedia.id
      );
      if (mIdx > 0) {
        const prevMedia: Media = data.getPlaylistMedia[mIdx - 1];
        if (prevMedia) setCurrentMedia(prevMedia);
      }
    }

    if (toggleNextMedia) {
      const mIdx = data.getPlaylistMedia.findIndex(
        (e: Media) => e.id === currentMedia.id
      );
      if (mIdx < data.getPlaylistMedia.length) {
        const nextMedia: Media = data.getPlaylistMedia[mIdx + 1];
        if (nextMedia) setCurrentMedia(nextMedia);
      }
    }
  }, [togglePrevMedia, toggleNextMedia]);

  return (
    <>
      <Typography variant="h5">{playlist.name}</Typography>
      <Box style={style} flexDirection="column">
        <List>
          {loading ? <CircularProgress /> : null}
          {data ? (
            <AppMediaList
              playlist={playlist}
              media={data.getPlaylistMedia || []}
              onLoadMore={() =>
                fetchMore({
                  variables: {
                    playlist,
                    limit: 10,
                    offset: data.getPlaylistMedia.length,
                  },
                })
              }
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
