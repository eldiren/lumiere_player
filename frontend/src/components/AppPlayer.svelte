<script lang="ts">
  import { run } from "svelte/legacy";

  import { getContextClient } from "@urql/svelte";
  import { Capacitor } from "@capacitor/core";
  import { Filesystem, Directory } from "@capacitor/filesystem";
  import AppCtrls from "./AppCtrls.svelte";
  import { isFullscreen, setFullscreen } from "../utils/fullScreen";
  import { MediaType } from "../interfaces/media";

  import {
    currentMedia,
    toggleNextMedia,
    vol,
    playing,
    currentTime,
    toggleFullscreen,
    togglePip,
    togglePlay,
    duration,
    database,
    playbackSpeed,
    muted
  } from "./AppStore.svelte";

  interface Props {
    style?: string;
  }

  let { style = "" }: Props = $props();
  const client = getContextClient();
  let lastID = $state("");
  let videoPlayer: HTMLVideoElement | null = $state(null);
  let videoRoot: HTMLDivElement | null = $state(null);
  let videoTrack: HTMLTrackElement | null = $state(null);
  let videoClass = $state("videoContainerAudio");

  let accumulatedTime = $state(0);
  let addedPlay = $state(false);
  let ctrlsMode = $state("none");
  let fullscreen = $state(false);
  let ctrlsTimer: NodeJS.Timeout;

  $effect(() => {
    videoClass = fullscreen
      ? "videoContainerFull"
      : $currentMedia.mediaType === MediaType.VideoTrack
        ? "videoContainerVideo"
        : "videoContainerAudio";
  });

  run(() => {
    let mediaUri = "";

    if (videoPlayer) {
      if (lastID !== $currentMedia._id) {
        (async () => {
          const mData = database.getLocalFilename($currentMedia._id);
          if (mData) {
            if (Capacitor.getPlatform() === "web") {
              if (videoPlayer.src) URL.revokeObjectURL(videoPlayer.src);

              const lFile = await Filesystem.readFile({
                path: mData,
                directory: Directory.Documents
              });

              mediaUri = URL.createObjectURL(lFile.data as unknown as Blob);
            } else {
              try {
                const lUri = await Filesystem.getUri({
                  path: mData,
                  directory: Directory.Documents
                });

                mediaUri = Capacitor.convertFileSrc(lUri.uri);
              } catch (err) {
                console.log(err);
              }
            }
          } else {
            mediaUri = $currentMedia.metadata.find((e: any) => e.name === "location")?.value;
          }
        })().then(() => {
          if (!videoPlayer || !videoTrack) return;

          lastID = $currentMedia._id;
          accumulatedTime = 0;
          addedPlay = false;
          currentTime.set(0);

          const artist = $currentMedia.metadata.find((m) => m.name === "artist")?.value;
          const album = $currentMedia.metadata.find((m) => m.name === "album")?.value;
          const artwork = $currentMedia.metadata.find((m) => m.name === "artwork")?.value;
          const subtitleUri = $currentMedia.metadata.find((e: any) => e.name === "subtitle")?.value;

          videoPlayer.src = mediaUri;
          videoTrack.src = subtitleUri || "";

          if (subtitleUri) videoPlayer.textTracks[0].mode = "showing";

          window.navigator.mediaSession.metadata = new MediaMetadata({
            title: $currentMedia.name,
            artist: artist ? artist : "",
            album: album ? album : ""
          });

          if (artwork && artwork.length)
            window.navigator.mediaSession.metadata["artwork"] = [{ src: artwork[0] }];

          videoPlayer.load();
          if ($playing) videoPlayer.play();
        });
      }
    }
  });

  $effect(() => {
    if ($togglePlay) {
      playing.set(!$playing);

      if (videoPlayer && videoPlayer.src) $playing ? videoPlayer.play() : videoPlayer.pause();

      togglePlay.set(false);
    }
  });

  $effect(() => {
    if (videoPlayer) videoPlayer.playbackRate = $playbackSpeed;
  });

  const handleEnd = () => {
    currentTime.set(0);
    toggleNextMedia.set(true);
  };

  const handleCtrls = () => {
    if (fullscreen) {
      ctrlsMode = "grid";

      clearTimeout(ctrlsTimer);
      ctrlsTimer = setTimeout(() => {
        ctrlsMode = "none";
      }, 5000);
    } else {
      ctrlsMode = "none";
    }
  };

  const processKeyDown = (e: KeyboardEvent & { currentTarget: EventTarget & Window }) => {
    if (
      (e.target as HTMLElement).tagName === "INPUT" ||
      (e.target as HTMLElement).tagName === "TEXTAREA" ||
      (e.target as HTMLElement).isContentEditable
    )
      return;

    switch (e.code) {
      case "ArrowLeft":
        e.preventDefault();

        currentTime.update((val) => val - 5);

        break;
      case "ArrowRight":
        e.preventDefault();

        currentTime.update((val) => val + 5);

        break;
      case "Space":
        e.preventDefault();
        togglePlay.set(true);

        break;
    }
  };

  $effect(() => {
    if ($toggleFullscreen) {
      setFullscreen(Capacitor.getPlatform() === "ios" ? videoPlayer : videoRoot);
      fullscreen = isFullscreen();

      toggleFullscreen.set(false);
    }
  });

  $effect(() => {
    if (!fullscreen) ctrlsMode = "none";
  });

  $effect(() => {
    if ($togglePip) {
      (async () => {
        try {
          if (videoPlayer) {
            // If there is no element in Picture-in-Picture yet, request for it
            if (videoPlayer !== document.pictureInPictureElement) {
              await videoPlayer.requestPictureInPicture();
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

      togglePip.set(false);
    }
  });

  $effect(() => {
    if (videoPlayer) videoPlayer.muted = $muted;
  });
</script>

<svelte:window
  onfullscreenchange={() => {
    fullscreen = isFullscreen();
  }}
  onkeydown={(e) => processKeyDown(e)}
/>

<div bind:this={videoRoot}>
  <div class={videoClass} {style} onmousemove={handleCtrls} role="presentation">
    <div class="videoPlayer">
      <video
        bind:this={videoPlayer}
        crossorigin="anonymous"
        playsInline
        onloadeddata={(e) => {
          duration.set(e.currentTarget.duration);
        }}
        bind:volume={$vol}
        bind:currentTime={$currentTime}
        ontimeupdate={() => {
          accumulatedTime = accumulatedTime + 0.2;
          if (!addedPlay && $duration) {
            if (accumulatedTime > 60 || accumulatedTime > $duration * 0.4) {
              addedPlay = true;
              accumulatedTime = 0;
              database.addPlay(client, {
                mediaID: $currentMedia._id
              });
            }
          }
        }}
        onended={handleEnd}
        onclick={() => togglePlay.set(true)}
        ><track
          bind:this={videoTrack}
          kind="captions"
          srclang="en"
          label="english_captions"
          default
        /></video
      >
    </div>
    <div class="ctrlsContainer" style="display: {ctrlsMode}">
      <AppCtrls fullscreen />
    </div>
  </div>
</div>

<style>
  .videoContainerAudio {
    display: grid;
    width: 0px;
    height: 0px;
    max-width: 0px;
  }

  .videoContainerVideo {
    display: grid;
    width: 100%;
    max-width: 420px;
    height: 240px;
  }

  .videoContainerFull {
    display: grid;
    width: 100%;
    height: 100vh;
    max-width: 100%;
  }

  .ctrlsContainer {
    grid-row: 1;
    grid-column: 1;
    z-index: 1;
    width: 100%;
    bottom: 0;
    position: absolute;
  }

  .videoPlayer {
    grid-row: 1;
    grid-column: 1;
  }

  .videoPlayer video {
    position: relative;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
</style>
