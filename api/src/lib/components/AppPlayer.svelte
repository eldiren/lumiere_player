<script lang="ts">
  import AppCtrls from "$lib/components/AppCtrls.svelte";
  import { isFullscreen, setFullscreen } from "$lib/client/fullScreen";
  import { MediaType } from "$lib/interfaces/media";
  import { currentMedia, toggleFullscreen, player } from "$lib/stores/app.svelte";

  interface Props {
    style?: string;
  }

  let { style = "" }: Props = $props();
  let videoRoot: HTMLDivElement | null = $state(null);
  let videoPlayerContainer: HTMLDivElement | null = $state(null);
  let videoClass = $state("videoContainerAudio");
  let ctrlsMode = $state("none");
  let fullscreen = $state(false);
  let ctrlsTimer: ReturnType<typeof setTimeout>;
  let ctrlsContainer: HTMLDivElement | null = $state(null);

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
      ctrlsTimer = setTimeout(function hide() {
        // Resting on the controls (reading the seek bar's preview, say) counts as using them.
        if (ctrlsContainer?.matches(":hover")) {
          ctrlsTimer = setTimeout(hide, 1000);
          return;
        }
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
      setFullscreen(videoRoot);
      fullscreen = isFullscreen();

      toggleFullscreen.set(false);
    }
  });

  $effect(() => {
    if (!fullscreen) ctrlsMode = "none";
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
      bind:this={ctrlsContainer}
      id="ctrlsContainer"
      class="absolute bottom-0 z-10 w-full"
      style="display: {ctrlsMode}; grid-row: 1; grid-column: 1;">
      <AppCtrls fullscreen portalTarget={fullscreen ? (videoRoot ?? undefined) : undefined} />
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
