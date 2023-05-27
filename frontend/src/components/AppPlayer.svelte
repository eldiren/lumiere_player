<script lang="ts">
  import { getContextClient } from "@urql/svelte";
  import { Capacitor } from "@capacitor/core";
  import { Filesystem, Directory } from "@capacitor/filesystem";
  import AppCtrls from "./AppCtrls.svelte";
  import { isFullscreen, setFullscreen } from "../utils/fullScreen";
  import { MediaType } from "../interfaces/media";
  import { onMount } from "svelte";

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
  } from "./AppStore";

  export let style = "";
  const client = getContextClient();
  let lastID = "";
  let videoPlayer = null;
  let videoRoot = null;
  let videoClass = "videoContainerAudio";

  let accumulatedTime = 0;
  let addedPlay = false;
  let ctrlsMode = "none";
  let fullscreen = false;
  let ctrlsTimer: NodeJS.Timeout;

  let youTubeAPIReady = false;
  let youTubeVideoReady = false;
  let ytPlayer: YT.Player | null = null;

  onMount(() => {
    let tag = document.createElement("script");

    tag.src = "https://www.youtube.com/iframe_api";
    let firstScriptTag = document.getElementsByTagName("script")[0];
    firstScriptTag.parentNode?.insertBefore(tag, firstScriptTag);
  });

  const onPlayerReady = (event: any) => {
    lastID = $currentMedia._id;
    accumulatedTime = 0;
    addedPlay = false;
    youTubeVideoReady = true;

    duration.set(ytPlayer.getDuration());
    if ($playing) event.target.playVideo();
  };

  const updateYoutubeProgress = () => {
    if (ytPlayer.getPlayerState() === YT.PlayerState.PLAYING) {
      currentTime.set(ytPlayer.getCurrentTime());
      setTimeout(updateYoutubeProgress);
    }
  };

  window.onYouTubeIframeAPIReady = () => {
    youTubeAPIReady = true;
  };

  $: {
    videoClass = fullscreen
      ? "videoContainerFull"
      : $currentMedia.mediaType === MediaType.VideoTrack
      ? "videoContainerVideo"
      : "videoContainerAudio";
  }

  $: if (ytPlayer && youTubeVideoReady) ytPlayer.setVolume($vol * 100);

  $: {
    if (ytPlayer && youTubeVideoReady) {
      const ytCurrentTime = ytPlayer.getCurrentTime();
      if ($currentTime < ytCurrentTime - 5 || $currentTime > ytCurrentTime + 1)
        ytPlayer.seekTo($currentTime, true);
    }
  }

  $: {
    let mediaUri = "";

    if (videoPlayer) {
      if (lastID !== $currentMedia._id) {
        videoPlayer.src = "";
        if (ytPlayer) {
          ytPlayer.stopVideo();
          ytPlayer.destroy();
          ytPlayer = null;
          youTubeVideoReady = false;
        }

        if ($currentMedia.mediaType === MediaType.YouTube) {
          mediaUri = $currentMedia.metadata.find(
            (e: any) => e.name === "youtubeID"
          )?.value;

          ytPlayer = new YT.Player("player", {
            height: "240",
            width: "300",
            videoId: mediaUri,
            playerVars: {
              controls: 0,
              playsinline: 1,
              rel: 0,
              enablejsapi: 1,
              origin:
                typeof window.api === "undefined"
                  ? "https://player.example.com"
                  : "https://localhost",
            },
            events: {
              onReady: onPlayerReady,
              onStateChange: updateYoutubeProgress,
            },
          });
        } else {
          (async () => {
            const mData = database.getLocalFilename($currentMedia._id);

            if (mData) {
              if (Capacitor.getPlatform() === "web") {
                if (videoPlayer.src) URL.revokeObjectURL(videoPlayer.src);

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
              mediaUri = $currentMedia.metadata.find(
                (e: any) => e.name === "location"
              )?.value;
            }
          })().then(() => {
            lastID = $currentMedia._id;
            accumulatedTime = 0;
            addedPlay = false;
            currentTime.set(0);

            const artist = $currentMedia.metadata.find(
              (m) => m.name === "artist"
            )?.value;

            const album = $currentMedia.metadata.find(
              (m) => m.name === "album"
            )?.value;

            const artwork = $currentMedia.metadata.find(
              (m) => m.name === "artwork"
            )?.value;

            videoPlayer.src = mediaUri;

            window.navigator.mediaSession.metadata = new MediaMetadata({
              title: $currentMedia.name,
              artist: artist ? artist : "",
              album: album ? album : "",
            });

            if (artwork && artwork.length)
              window.navigator.mediaSession.metadata["artwork"] = [
                { src: artwork[0] },
              ];

            videoPlayer.load();
            if ($playing) videoPlayer.play();
          });
        }
      }
    }
  }

  $: if ($togglePlay) {
    playing.set(!$playing);

    if (videoPlayer.src) $playing ? videoPlayer.play() : videoPlayer.pause();

    if (ytPlayer) {
      if (!$playing) ytPlayer.pauseVideo();
      else {
        ytPlayer.seekTo($currentTime, true);
        ytPlayer.playVideo();
      }
    }

    togglePlay.set(false);
  }

  $: if (videoPlayer) videoPlayer.playbackRate = $playbackSpeed;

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

  const processKeyDown = (
    e: KeyboardEvent & { currentTarget: EventTarget & Window }
  ) => {
    if ((e.target as HTMLElement).tagName !== "INPUT") {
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
    }
  };

  $: if ($toggleFullscreen) {
    setFullscreen(Capacitor.getPlatform() === "ios" ? videoPlayer : videoRoot);
    fullscreen = isFullscreen();

    toggleFullscreen.set(false);
  }

  $: if (!fullscreen) ctrlsMode = "none";

  $: if ($togglePip) {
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
</script>

<svelte:window
  on:fullscreenchange={() => {
    fullscreen = isFullscreen();
  }}
  on:keydown={(e) => processKeyDown(e)}
/>

<div bind:this={videoRoot}>
  <div id="player" />
  <div class={videoClass} {style} on:mousemove={handleCtrls}>
    <div class="videoPlayer">
      <video
        bind:this={videoPlayer}
        playsInline
        on:loadeddata={(e) => {
          duration.set(e.currentTarget.duration);
        }}
        bind:volume={$vol}
        bind:currentTime={$currentTime}
        on:timeupdate={() => {
          accumulatedTime = accumulatedTime + 0.2;
          if (!addedPlay && $duration) {
            if (accumulatedTime > 60 || accumulatedTime > $duration * 0.4) {
              addedPlay = true;
              accumulatedTime = 0;
              database.addPlay(client, {
                mediaID: $currentMedia._id,
              });
            }
          }
        }}
        on:ended={handleEnd}
        on:click={() => togglePlay.set(true)}
        ><track
          src=""
          kind="captions"
          srclang="en"
          label="english_captions"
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
