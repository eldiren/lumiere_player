import React from "react";
import { getPlaylistMediaQuery } from "../graphql";
import { useQuery } from "@apollo/client";

import {
  Box,
  List,
  CircularProgress,
} from "@material-ui/core";
import AppMediaList from "./AppMediaList";

interface ContainerProps {
  playlist: string;
  mediaChange: any;
}

const AppMediaListQuery: React.FC<ContainerProps> = ({
  playlist,
  mediaChange,
}) => {
  const { error, loading, data, fetchMore } = useQuery(getPlaylistMediaQuery, {
    variables: { playlist, limit: 10, offset: 0 },
  });

  React.useEffect(() => {

  }, [playlist]);

  return (
    <>
      <h3>Media</h3>
      <Box flexDirection="column" style={{ maxHeight: 800, overflow: "auto" }}>
        <List>
          {loading ? <CircularProgress /> : null}
          {data ? (
            <AppMediaList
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
