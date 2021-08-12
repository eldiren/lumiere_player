import React from "react";
import { getPlaylistMediaQuery } from "../graphql";
import { useQuery } from "@apollo/client";

import {
  Box,
  List,
  CircularProgress,
} from "@material-ui/core";
import AppMediaList from "./AppMediaList";
import { Media } from "../interfaces/media";

interface ContainerProps {
  playlist: string;
  mediaChange: (media: Media) => void;
  style?: any;
}

const AppMediaListQuery: React.FC<ContainerProps> = ({
  playlist,
  mediaChange,
  style
}) => {
  const { error, loading, data, fetchMore } = useQuery(getPlaylistMediaQuery, {
    variables: { playlist, limit: 10, offset: 0 },
  });

  React.useEffect(() => {

  }, [playlist]);

  return (
    <>
      <h3>Media</h3>
      <Box style={style} flexDirection="column">
        <List>
          {loading ? <CircularProgress /> : null}
          {data ? (
            <AppMediaList
              albums={playlist==="Albums"}
              playlist={playlist}
              media={data.getPlaylistMedia || []}
              mediaChange={mediaChange}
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
