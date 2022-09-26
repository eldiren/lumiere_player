import React from "react";
import { styled } from "@mui/material";
import { useMutation } from "urql";
import { addPlayMutation } from "../graphql";
import useFullScreen from "../utils/useFullScreen";
import { useMediaState, usePlayerState } from "./AppStateContext";
import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { useDatabaseState } from "./DatabaseStateContext";
import AppCtrls from "./AppCtrls";

import {
  AddPlayMutationData,
  AddPlayMutationVars,
  Media,
} from "../interfaces/media";
import useTimeout from "../utils/useTimeout";

interface CtrlsContainerProps {
  displayCtrls: boolean | (() => void);
}

interface VideoContainerProps {
  isFullscreen: boolean | (() => void);
  media: Media;
}

const VideoContainer = styled("div", {
  shouldForwardProp: (props) => props !== "isFullscreen",
})<VideoContainerProps>(({ media, isFullscreen }) => {
  const kind = media.metadata.find((e: any) => e.name === "kind");
  let value = {
    display: "grid",
    width: "0px",
    height: "0px",
    maxWidth: "0px",
  };

  if (isFullscreen) {
    value["width"] = "100%";
    value["height"] = "100vh";
    value["maxWidth"] = "100%";
  } else if (kind?.value === "MPEG-4 video file") {
    value["width"] = "100%";
    value["maxWidth"] = "300px";
    value["height"] = "240px";
  }

  return value;
});

const CtrlsContainer = styled("div", {
  name: "CtrlsContainer",
  shouldForwardProp: (props) => props !== "displayCtrls",
})<CtrlsContainerProps>(({ displayCtrls }) => ({
  display: displayCtrls ? "grid" : "none",
  gridRow: 1,
  gridColumn: 1,
  zIndex: 1,
  bottom: "0",
  width: "100%",
  alignItems: "end",
}));

const VideoElement = styled("video")(() => ({
  gridRow: 1,
  gridColumn: 1,
  width: "100%",
  alignItems: "center",
}));

interface ContainerProps {
  style?: any;
}

const AppPlayer: React.FC<ContainerProps> = ({ style }) => {
  const {
    playing,
    setPlaying,
    vol,
    currentPos,
    setCurrentPos,
    setCurrentTime,
    toggleFullscreen,
    togglePip,
    togglePlayPostion,
    setTogglePlayPosition,
    setToggleFullscreen,
    setTogglePip,
    duration,
    setDuration,
  } = usePlayerState();
  const [lastID, setlastID] = React.useState("");
  const { currentMedia, setToggleNextMedia } = useMediaState();
  const { getLocalFilename } = useDatabaseState();

  let videoPlayer = React.useRef<HTMLVideoElement>(null);
  let videoRoot = React.useRef<HTMLDivElement>(null);

  const [, addPlay] = useMutation<AddPlayMutationData, AddPlayMutationVars>(
    addPlayMutation
  );
  const [accumulatedTime, setAccumulatedTime] = React.useState(0);
  const [addedPlay, setAddedPlay] = React.useState(false);
  const [isFullscreen] = useFullScreen(videoRoot);
  const [ctrlsActive, setCtrlsActive] = React.useState(false);
  const [ctrlsDelay, setCtrlsDelay] = React.useState<number | null>(null);

  useTimeout(() => {
    setCtrlsActive(false);
    setCtrlsDelay(null);
  }, ctrlsDelay);

  const keyCheck = React.useCallback((e) => {
    const videoEle = videoPlayer.current;
    if (e.target.tagName !== "INPUT") {
      switch (e.key) {
        case "ArrowLeft":
          e.preventDefault();
          if (videoEle) videoEle.currentTime = videoEle.currentTime - 5;

          break;
        case "ArrowRight":
          e.preventDefault();
          if (videoEle) videoEle.currentTime = videoEle.currentTime + 5;

          break;
      }
    }
  }, []);

  React.useEffect(() => {
    document.addEventListener("keydown", keyCheck, false);

    return () => {
      document.removeEventListener("keydown", keyCheck, false);
    };
  }, []);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;

    if (videoEle) videoEle.volume = vol;
  }, [vol]);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;
    if (videoEle)
      if (!addedPlay) {
        if (accumulatedTime > 60 || accumulatedTime > videoEle.duration * 0.4) {
          setAddedPlay(true);
          setAccumulatedTime(0);
          addPlay({ mediaID: currentMedia._id });
        }
      }
  }, [accumulatedTime]);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;
    let mediaUri = "";

    if (videoEle) {
      if (lastID !== currentMedia._id) {
        (async () => {
          const mData = getLocalFilename(currentMedia._id);
          if (mData) {
            if (Capacitor.getPlatform() === "web") {
              if (videoEle.src) URL.revokeObjectURL(videoEle.src);

              const lFile = await Filesystem.readFile({
                path: mData,
                directory: Directory.Documents,
              });

              mediaUri = URL.createObjectURL(lFile.data as unknown as Blob);
            } else {
              try {
                const lUri = await Filesystem.getUri({
                  path: mData,
                  directory: Directory.Documents,
                });

                mediaUri = Capacitor.convertFileSrc(lUri.uri);
              } catch (err) {
                console.log(err);
              }
            }
          } else {
            mediaUri = currentMedia.metadata.find(
              (e: any) => e.name === "location"
            )?.value;
          }
        })().then(() => {
          setlastID(currentMedia._id);
          setAccumulatedTime(0);
          setAddedPlay(false);

          videoEle.src = mediaUri;
          videoEle.load();
          if (playing) videoEle.play();
        });
      }
    }
  }, [currentMedia]);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;

    if (videoEle) {
      if (videoEle.src) {
        if (!playing) videoEle.pause();
        else {
          if (currentPos) videoEle.currentTime = currentPos * duration;

          videoEle.play();
        }
      } else setPlaying(false);
    }
  }, [playing]);

  const handleEnd = () => {
    setCurrentPos(0);
    setCurrentTime(0);
    setToggleNextMedia(true);
  };

  const handleCtrls = () => {
    if (isFullscreen) {
      setCtrlsActive(true);
      setCtrlsDelay(5000);
    } else {
      setCtrlsActive(false);
      setCtrlsDelay(null);
    }
  };

  React.useEffect(() => {
    if (togglePlayPostion) {
      const videoEle = videoPlayer.current;

      if (videoEle) {
        videoEle.currentTime = currentPos * duration;
      }
      setTogglePlayPosition(false);
    }
  }, [togglePlayPostion]);

  React.useEffect(() => {
    if (toggleFullscreen) {
      const videoRootEle = videoRoot.current;

      if (videoRootEle) {
        isFullscreen
          ? document.exitFullscreen()
          : videoRootEle.requestFullscreen();
      }
      setToggleFullscreen(false);
    }
  }, [toggleFullscreen]);

  React.useEffect(() => {
    setCtrlsActive(false);
  }, [isFullscreen]);

  React.useEffect(() => {
    if (togglePip) {
      (async () => {
        try {
          const videoEle = videoPlayer.current;
          if (videoEle) {
            // If there is no element in Picture-in-Picture yet, request for it
            if (videoEle !== document.pictureInPictureElement) {
              await videoEle.requestPictureInPicture();
            }
            // If Picture-in-Picture already exists, exit the mode
            else {
              await document.exitPictureInPicture();
            }
          }
        } catch (error) {
          console.log(error);
        }
      })();

      setTogglePip(false);
    }
  }, [togglePip]);

  return (
    <div ref={videoRoot}>
      <VideoContainer
        style={style}
        isFullscreen={isFullscreen}
        media={currentMedia}
        onMouseMove={handleCtrls}
      >
        <VideoElement
          playsInline
          ref={videoPlayer}
          onLoadedData={(e) => {
            setDuration(e.currentTarget.duration);
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
            setCurrentPos(e.currentTarget.currentTime / duration);
            setAccumulatedTime(accumulatedTime + 0.2);
          }}
          onEnded={handleEnd}
          onClick={() => setPlaying(!playing)}
        />
        <CtrlsContainer displayCtrls={ctrlsActive}>
          <AppCtrls />
        </CtrlsContainer>
      </VideoContainer>
    </div>
  );
};

export default AppPlayer;
