<script lang="ts">
  import { Capacitor } from "@capacitor/core";
  import AppCtrls from "./AppCtrls.svelte";
  import { isFullscreen, setFullscreen } from "../utils/fullScreen";
  import { MediaType } from "../interfaces/media";
  import { currentMedia, toggleFullscreen, player } from "./AppStore.svelte";

  interface Props {
    style?: string;
  }

  let { style = "" }: Props = $props();
  let videoRoot: HTMLDivElement | null = $state(null);
  let videoPlayerContainer: HTMLDivElement | null = $state(null);
  let videoClass = $state("videoContainerAudio");
  let ctrlsMode = $state("none");
  let fullscreen = $state(false);
  let ctrlsTimer: NodeJS.Timeout;

  $effect(() => {
    if (videoPlayerContainer) videoPlayerContainer.appendChild($player.video);
  });

  $effect(() => {
    videoClass = fullscreen
      ? "videoContainerFull"
      : $currentMedia.mediaType === MediaType.VideoTrack
        ? "videoContainerVideo"
        : "videoContainerAudio";
  });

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

        player.seek($player.currentTime - 5);

        break;
      case "ArrowRight":
        e.preventDefault();

        player.seek($player.currentTime + 5);

        break;
      case "Space":
        e.preventDefault();
        player.play();

        break;
    }
  };

  $effect(() => {
    if ($toggleFullscreen) {
      setFullscreen(Capacitor.getPlatform() === "ios" ? videoPlayerContainer : videoRoot);
      fullscreen = isFullscreen();

      toggleFullscreen.set(false);
    }
  });

  $effect(() => {
    if (!fullscreen) ctrlsMode = "none";
  });

  $effect(() => {
    if (typeof window.api !== "undefined") {
      window.api.onScreenshot(() => {
        const video = $player.video;
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/png");
          const base64Data = dataUrl.replace(/^data:image\/png;base64,/, "");
          window.api.invokeSaveScreenshot(base64Data);
        }
      });
    }
  });
</script>

<svelte:window
  onfullscreenchange={() => {
    fullscreen = isFullscreen();
  }}
  onkeydown={(e) => processKeyDown(e)} />

<div bind:this={videoRoot}>
  <div class={videoClass} {style} onmousemove={handleCtrls} role="presentation">
    <div
      bind:this={videoPlayerContainer}
      class="overflow-hidden bg-black"
      style="grid-row: 1; grid-column: 1;">
    </div>
    <div
      id="ctrlsContainer"
      class="absolute bottom-0 z-10 w-full"
      style="display: {ctrlsMode}; grid-row: 1; grid-column: 1;">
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
</style>
