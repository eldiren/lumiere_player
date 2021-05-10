import React from 'react';
import './AppPlayer.css';
import { Track } from '../interfaces/track';

import {
  Box, 
  Toolbar,
  Slider,
  Icon,
  Button
} from '@material-ui/core';


interface ContainerProps { 
  track: Track
}

const AppPlayer: React.FC<ContainerProps> = ({track}) => {
  const [playing, setPlaying] = React.useState(false);
  const [vol, setVol] = React.useState(.3)
  let audioPlayer = React.createRef<HTMLAudioElement>();
  let videoPlayer = React.createRef<HTMLVideoElement>();

  //console.log(track.name);

  React.useEffect(() => {
    const audioEle = audioPlayer.current;
    
    if(audioEle) audioEle.volume = vol;
  }, [vol]);
  
  React.useEffect(() => {
    if(track.kind == "MPEG audio file") {
      const audioEle = audioPlayer.current;
      
      if(audioEle) {
        let songRootLoc = 'https://storage.example.com/minio/'
        const songUri = songRootLoc + 'media' + track.location;
        if(audioEle.src != songUri) audioEle.src = songUri;
        console.log(songUri);
        audioEle.load();

        if(!playing) 
          audioEle.pause();
        else 
          audioEle.play();
      }
    }
  }, [playing]);

  function isFirstPlaying() {
    return false;
  }

  function previous() {

  }

  function isLastPlaying() {
    return false;
  }
  function next(){

  }

  return (
    <Box flexDirection="column">
      <Box className="content">
        <Box className="logo">
          <Icon>music_note</Icon>
          <Box>Audio Player</Box>
          <video ref={videoPlayer} style={{display: "none"}}></video>
          <audio ref={audioPlayer}></audio>
        </Box>
      </Box>
      <Box className="media-footer">
        <Box bgcolor="grey.300" flexDirection="row">
          <Box>
            <Slider min={0} max={1} step={.01} value={vol}
            onChange={(e, v) => { if(typeof v === "number") setVol(v) }} />
          </Box>
          <Box>
            <Button startIcon={<Icon>skip_previous</Icon>} disabled={isFirstPlaying()} onClick={previous}></Button>
            <Button startIcon={
              playing ? <Icon>pause</Icon> : <Icon>play_circle_filled</Icon>
            }
            onClick={() => {setPlaying(!playing)}}>
            </Button>
            <Button startIcon={<Icon>skip_next</Icon>} disabled={isLastPlaying()} onClick={next}></Button>
          </Box>
        </Box>
      </Box>
    </Box>
  );
};

export default AppPlayer;
