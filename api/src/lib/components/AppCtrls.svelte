<script lang="ts">
  import { Slider } from "$lib/components/lumiere-ui";
  import { Popover, Button } from "bits-ui";
  import { FormInput } from "$lib/components/lumiere-ui";
  import { scrubPreviewFor } from "$lib/client/scrubPreview.svelte";
  import { MediaType } from "$lib/interfaces/media";

  import {
    currentMedia,
    togglePrevMedia,
    toggleNextMedia,
    toggleFullscreen,
    editMedia,
    appDrawerOpen,
    player,
    MediaListStore,
    shuffleMode,
    repeatMode,
    toggleShuffle,
    cycleRepeatMode
  } from "$lib/stores/app.svelte";

  interface Props {
    style?: any;
    fullscreen?: boolean;
    portalTarget?: HTMLElement;
  }

  let { style = undefined, fullscreen = false, portalTarget = undefined }: Props = $props();
  let artist = $state("");
  let album = $state("");
  let noteValue = $state("");
  let ytbookmark: boolean = $state(false);
  let editingTime: number | null = $state(null);
  let editNoteValue = $state("");

  // Only video has frames to preview; audio keeps the plain time tooltip.
  const preview = $derived(
    $currentMedia.mediaType === MediaType.VideoTrack ? scrubPreviewFor($player.video) : undefined
  );

  const millisecondsToTime = (time: number) => {
    return new Date(1000 * time).toISOString().substr(11, 8);
  };

  $effect(() => {
    artist = $currentMedia.metadata.find((m) => m.name === "artist")?.value || "";
    album = $currentMedia.metadata.find((m) => m.name === "album")?.value || "";
  });
</script>

<div
  class="w-screen md:h-full md:w-full"
  {style}
  onclick={(e) => e.stopPropagation()}
  onkeypress={(e) => e.stopPropagation()}
  role="button"
  tabindex="0">
  <div
    class="playerCtrlContainer"
    style="--ctrls-bg: {fullscreen ? 'linear-gradient(rgba(0, 0, 0, .25), #151515FF)' : '#71717b'}">
    <div id="timeslider" class="flex items-center gap-1.5" style="grid-area: timeslider;">
      <div id="vol" class="group hidden items-center gap-2 md:flex">
        <Button.Root
          class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
          onclick={() => player.mute()}
          onkeypress={() => ($player.video.muted = !$player.video.muted)}>
          <i class="material-icons text-zinc-800 dark:text-zinc-200"
            >{$player.video.muted ? "volume_mute" : "volume_up"}</i>
        </Button.Root>
        <div class="hidden w-20 group-hover:block" id="volSlider">
          <Slider min={0} max={1} value={$player.volume} onclick={(v) => player.setVolume(v)} />
        </div>
      </div>
      <Slider
        min={0}
        max={$player.duration || 1}
        bind:value={$player.currentTime}
        onclick={(v) => player.seek(v)}
        format={millisecondsToTime}
        {preview}
        ticks={!!$currentMedia.bookmarks.length}
        tickData={$currentMedia.bookmarks} />
    </div>

    <div class="playCtrls">
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        onclick={() => toggleShuffle()}>
        <i
          class="material-icons {$shuffleMode
            ? 'text-orange-500'
            : 'text-zinc-800 dark:text-zinc-200'}">shuffle</i>
      </Button.Root>
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        onclick={() => ($togglePrevMedia = true)}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200">skip_previous</i>
      </Button.Root>
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        onclick={() => {
          player.play();
        }}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200"
          >{$player.isPlaying ? "pause" : "play_circle_filled"}</i>
      </Button.Root>
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        onclick={() => ($toggleNextMedia = true)}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200">skip_next</i>
      </Button.Root>
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        onclick={() => cycleRepeatMode()}>
        <i
          class="material-icons {$repeatMode !== 0
            ? 'text-orange-500'
            : 'text-zinc-800 dark:text-zinc-200'}">{$repeatMode === 2 ? "repeat_one" : "repeat"}</i>
      </Button.Root>
    </div>

    <div
      id="timesContainer"
      class="flex w-27.25 text-xs whitespace-nowrap"
      style="grid-area: time;">
      <p class="text-zinc-800 dark:text-zinc-200">{millisecondsToTime($player.currentTime)}</p>
      <p class="mx-1.5 text-zinc-800 dark:text-zinc-200">/</p>
      <p class="text-zinc-800 dark:text-zinc-200">{millisecondsToTime($player.duration)}</p>
    </div>
    <p
      id="trackTitle"
      class="ml-4 overflow-hidden text-xs text-ellipsis whitespace-nowrap text-zinc-800 dark:text-zinc-200"
      style="grid-area: title;">
      {$currentMedia.name}
    </p>

    <div class="metaMenu">
      <Button.Root
        class="ml-auto flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        onclick={(e: MouseEvent) => {
          editMedia.set([$currentMedia]);
          appDrawerOpen.set(true);
          e.stopPropagation();
        }}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200">menu</i>
      </Button.Root>
    </div>

    <div class="meta">
      <p
        class="overflow-hidden text-sm text-ellipsis whitespace-nowrap text-zinc-800 dark:text-zinc-200">
        {artist}
      </p>
      {#if artist && album}
        <p
          class="overflow-hidden text-sm text-ellipsis whitespace-nowrap text-zinc-800 dark:text-zinc-200">
          •
        </p>
      {/if}
      <p
        class="overflow-hidden text-sm text-ellipsis whitespace-nowrap text-zinc-800 dark:text-zinc-200">
        {album}
      </p>
    </div>

    <div class="secondaryCtrls">
      <Popover.Root>
        <Popover.Trigger
          class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400">
          <i class="material-icons text-zinc-800 dark:text-zinc-200">bookmark_add</i>
        </Popover.Trigger>
        <Popover.Portal to={portalTarget}>
          <Popover.Content
            class="m-4 flex h-96 max-w-3xl flex-1 flex-col rounded-sm bg-zinc-900 p-4 shadow-md">
            <div class="h-fit">
              <FormInput type="textarea" name="note" bind:value={noteValue} />
              <div class="flex items-center gap-2 p-2">
                <Button.Root
                  class="rounded-sm bg-zinc-400 px-4 py-1 text-black hover:bg-zinc-400/85"
                  onclick={() => {
                    MediaListStore.addBookmark({
                      mediaID: $currentMedia._id,
                      note: noteValue,
                      time: $player.currentTime,
                      ytID: ytbookmark ? noteValue : undefined
                    });
                    noteValue = "";
                  }}>
                  Add
                </Button.Root>
                <Button.Root
                  class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
                  onclick={() => (ytbookmark = !ytbookmark)}
                  ><i
                    class="text-zinc-800 dark:text-zinc-200 {ytbookmark
                      ? 'material-icons'
                      : 'material-icons-two-tone'}">subscriptions</i
                  ></Button.Root>
              </div>
            </div>
            <ul class="flex min-h-0 flex-1 flex-col overflow-y-scroll">
              {#each $currentMedia.bookmarks as bookmark}
                <li class="flex h-fit w-full items-center gap-2 p-2 hover:bg-zinc-600">
                  {#if editingTime === bookmark.time}
                    <p class="text-left text-zinc-800 dark:text-zinc-200">
                      {millisecondsToTime(bookmark.time)}
                    </p>
                    <div class="flex flex-1 items-center gap-2">
                      <FormInput type="textarea" name="editNote" bind:value={editNoteValue} />
                      <Button.Root
                        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
                        onclick={() => {
                          MediaListStore.updateBookmark({
                            mediaID: $currentMedia._id,
                            time: bookmark.time,
                            note: editNoteValue
                          });
                          editingTime = null;
                        }}>
                        <i class="material-icons text-zinc-800 dark:text-zinc-200">check</i>
                      </Button.Root>
                      <Button.Root
                        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
                        onclick={() => (editingTime = null)}>
                        <i class="material-icons text-zinc-800 dark:text-zinc-200">close</i>
                      </Button.Root>
                    </div>
                  {:else}
                    <Button.Root onclick={() => player.seek(bookmark.time)}>
                      <div>
                        <p class="text-left text-zinc-800 dark:text-zinc-200">
                          {millisecondsToTime(bookmark.time)}
                        </p>
                        <p class="text-left text-sm text-zinc-300">{bookmark.note}</p>
                      </div>
                    </Button.Root>
                    <div class="ml-auto flex items-center">
                      <Button.Root
                        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
                        onclick={() => {
                          editingTime = bookmark.time;
                          editNoteValue = bookmark.note;
                        }}>
                        <i class="material-icons text-zinc-800 dark:text-zinc-200">edit</i>
                      </Button.Root>
                      <Button.Root
                        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
                        onclick={() => {
                          MediaListStore.removeBookmark({
                            mediaID: $currentMedia._id,
                            time: bookmark.time
                          });
                        }}>
                        <i class="material-icons text-zinc-800 dark:text-zinc-200">delete</i>
                      </Button.Root>
                    </div>
                  {/if}
                </li>
              {/each}
            </ul>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>

      <Popover.Root>
        <Popover.Trigger
          class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
          ><i class="material-icons text-zinc-800 dark:text-zinc-200">speed</i></Popover.Trigger>
        <Popover.Portal to={portalTarget}>
          <Popover.Content
            class="flex h-fit w-fit flex-1 flex-col rounded-sm bg-zinc-900 py-4 shadow-md">
            <ul>
              {#each [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75] as time}
                <li class="px-4 py-2 hover:bg-zinc-600">
                  <Button.Root onclick={() => ($player.video.playbackRate = time)}>
                    <p class=" text-zinc-800 dark:text-zinc-200">{time}</p>
                  </Button.Root>
                </li>
              {/each}
            </ul>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        onclick={() => toggleFullscreen.set(true)}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200">fullscreen</i>
      </Button.Root>
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        onclick={() => player.togglePip()}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200">picture_in_picture</i>
      </Button.Root>
    </div>
  </div>
</div>

<style>
  .playerCtrlContainer {
    display: grid;
    background: var(--ctrls-bg);
    padding: 10px;
    align-items: center;
    gap: 5px;
    grid-template-rows: 24px 1fr 1fr;
    grid-template-columns: 0.5fr 0.5fr 3fr 0.2fr;
    grid-template-areas:
      "timeslider timeslider timeslider timeslider"
      "playctrls time title menu"
      "meta meta secondaryctls secondaryctls";
  }

  .meta {
    grid-area: meta;
    display: flex;
    gap: 0.5em;
  }

  .metaMenu {
    grid-area: menu;
    justify-self: end;
  }

  .playCtrls {
    grid-area: playctrls;
    display: flex;
    align-items: center;
    gap: 10px;
    justify-content: space-around;
  }

  .secondaryCtrls {
    grid-area: secondaryctls;
    display: flex;
    justify-content: flex-end;
  }

  @media only screen and (max-width: 600px) {
    .playerCtrlContainer {
      grid-template-rows: 24px 1fr 32px 32px 1fr;
      grid-template-columns: 3fr 1fr;
      grid-template-areas:
        "timeslider time"
        "playctrls menu"
        "title title"
        "meta meta"
        "secondaryctls secondaryctls";
    }
  }
</style>
