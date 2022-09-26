import React from "react";
import { styled } from "@mui/material";
import { useMutation } from "urql";
import { addPlayMutation } from "../graphql";
import useFullScreen from "../utils/useFullScreen";
import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { useDatabaseState } from "./DatabaseStateContext";
import AppCtrls from "./AppCtrls";

import {
  playing,
  vol,
  currentPos,
  currentTime,
  toggleFullscreen,
  togglePip,
  togglePlayPosition,
  duration,
  currentMedia,
  toggleNextMedia,
} from "../utils/state";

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
  const [lastID, setlastID] = React.useState("");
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

    if (videoEle) videoEle.volume = vol.value;
  }, [vol.value]);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;
    if (videoEle)
      if (!addedPlay) {
        if (accumulatedTime > 60 || accumulatedTime > videoEle.duration * 0.4) {
          setAddedPlay(true);
          setAccumulatedTime(0);
          addPlay({ mediaID: currentMedia.value._id });
        }
      }
  }, [accumulatedTime]);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;
    let mediaUri = "";

    if (videoEle) {
      if (lastID !== currentMedia.value._id) {
        (async () => {
          const mData = getLocalFilename(currentMedia.value._id);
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
            mediaUri = currentMedia.value.metadata.find(
              (e: any) => e.name === "location"
            )?.value;
          }
        })().then(() => {
          setlastID(currentMedia.value._id);
          setAccumulatedTime(0);
          setAddedPlay(false);

          videoEle.src = mediaUri;
          videoEle.load();
          if (playing.value) videoEle.play();
        });
      }
    }
  }, [currentMedia.value]);

  React.useEffect(() => {
    const videoEle = videoPlayer.current;

    if (videoEle) {
      if (videoEle.src) {
        if (!playing.value) videoEle.pause();
        else {
          if (currentPos.value)
            videoEle.currentTime = currentPos.value * duration.value;

          videoEle.play();
        }
      } else playing.value = false;
    }
  }, [playing.value]);

  const handleEnd = () => {
    currentPos.value = 0;
    currentTime.value = 0;
    toggleNextMedia.value = true;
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
    if (togglePlayPosition.value) {
      const videoEle = videoPlayer.current;

      if (videoEle) {
        videoEle.currentTime = currentPos.value * duration.value;
      }
      togglePlayPosition.value = false;
    }
  }, [togglePlayPosition.value]);

  React.useEffect(() => {
    if (toggleFullscreen.value) {
      const videoRootEle = videoRoot.current;

      if (videoRootEle) {
        isFullscreen
          ? document.exitFullscreen()
          : videoRootEle.requestFullscreen();
      }
      toggleFullscreen.value = false;
    }
  }, [toggleFullscreen.value]);

  React.useEffect(() => {
    setCtrlsActive(false);
  }, [isFullscreen]);

  React.useEffect(() => {
    if (togglePip.value) {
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

      togglePip.value = false;
    }
  }, [togglePip.value]);

  return (
    <div ref={videoRoot}>
      <VideoContainer
        style={style}
        isFullscreen={isFullscreen}
        media={currentMedia.value}
        onMouseMove={handleCtrls}
      >
        <VideoElement
          playsInline
          ref={videoPlayer}
          onLoadedData={(e) => {
            duration.value = e.currentTarget.duration;
          }}
          onTimeUpdate={(e) => {
            currentTime.value = e.currentTarget.currentTime;
            currentPos.value = e.currentTarget.currentTime / duration.value;
            setAccumulatedTime(accumulatedTime + 0.2);
          }}
          onEnded={handleEnd}
          onClick={() => (playing.value = !playing.value)}
        />
        <CtrlsContainer displayCtrls={ctrlsActive}>
          <AppCtrls />
        </CtrlsContainer>
      </VideoContainer>
    </div>
  );
};

export default AppPlayer;
