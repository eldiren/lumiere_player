import React from 'react';
import { getTracksQuery } from '../graphql';
import { useQuery } from '@apollo/client';
import { Track } from '../interfaces/track';
import './AppTracks.css';

import {
  Box,
  Divider,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Icon,
  CircularProgress
} from '@material-ui/core';

interface ContainerProps {
  playlist: string,
  trackChange: any
}

const AppTracks: React.FC<ContainerProps> = ({ playlist, trackChange }) => {
  const { error, loading, data } = useQuery(getTracksQuery);

  //React.useEffect(() => {console.log(data);}, [data]);

  return (
    <Box flexDirection="column">
      <List>
        <h3>Songs</h3>
        {loading ?
          <CircularProgress />
          :
          //let i = index;
          data ?
            data.getTracks.map((track: Track) => {
              return (
                <>
                  <ListItem button onClick={(e) => { trackChange(track) }}>
                    <Icon color="primary">music_note</Icon>
                    <h4>{track.name}</h4>
                    <h5>by {track.artist}</h5>
                    <Icon color="primary" >volume_up</Icon>
                    <h6>ERROR</h6>
                  </ListItem>
                  <Divider />
                </>
              )
            })
            :
            <p>No Tracks</p>
        }
      </List>
    </Box>
  );
};

export default AppTracks;
