import React from "react";
import { getTracksQuery } from "../graphql";
import { useQuery } from "@apollo/client";

import {
  Box,
  Divider,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Icon,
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
  const { error, loading, data, fetchMore } = useQuery(getTracksQuery, {
    variables: { limit: 10, offset: 0 },
  });

  return (
    <Box flexDirection="column" style={{ maxHeight: 800, overflow: "auto" }}>
      <h3>Media</h3>
      <List>
        {loading ? <CircularProgress /> : null}
        {data ? (
          <AppMediaList
            media={data.getTracks || []}
            mediaChange={mediaChange}
            onLoadMore={() =>
              fetchMore({
                variables: {
                  limit: 10,
                  offset: data.getTracks.length,
                },
              })
            }
          />
        ) : (
          <p>No Media</p>
        )}
      </List>
    </Box>
  );
};

export default AppMediaListQuery;
