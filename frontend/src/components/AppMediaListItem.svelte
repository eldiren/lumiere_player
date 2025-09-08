<script lang="ts">
  import { getContextClient } from "@urql/svelte";
  import { type Media, MediaType, IDQuickPlay } from "../interfaces/media";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { playlist, database, editMedia, appDrawerOpen } from "./AppStore";
  import { Button, Separator, Tooltip } from "bits-ui";
  import UnknownMusic from "../assets/img/unknown_music.png";
  import UnknownVideo from "../assets/img/unknown_video.png";
  import UnknownCollection from "../assets/img/unknown_collection.png";
  import { createEventDispatcher } from "svelte";

  export let media: Media;
  export let showSelect: boolean;
  export let selected: boolean;

  let mediaIcon: string;

  const client = getContextClient();
  const dispatch = createEventDispatcher();

  const getCoverArt = () => {
    if (media.artwork.length) return media.artwork[0];
    else if (media.mediaType === MediaType.AudioTrack) return UnknownMusic;
    else if (media.mediaType === MediaType.VideoTrack) return UnknownVideo;
    else return UnknownCollection;
  };

  $: {
    mediaIcon = {
      [MediaType.AudioTrack]: "audiotrack",
      [MediaType.VideoTrack]: "movie",
      [MediaType.Playlist]: "perm_media",
      [MediaType.Collection]: "perm_media",
      [MediaType.Album]: "album",
      [MediaType.YouTube]: "movie"
    }[media.mediaType];
  }
</script>

<li
  on:mousedown={() => dispatch("startDrag")}
  on:touchstart={() => dispatch("startDrag")}
  on:mouseup={() => dispatch("stopDrag")}
  on:touchend={() => dispatch("stopDrag")}
  role="presentation"
  class="relative w-full"
>
  <Button.Root
    class="flex w-full flex-row items-center px-1 py-2 hover:bg-zinc-200 dark:hover:bg-zinc-600"
    on:click={() => {
      switch (media.mediaType) {
        case MediaType.AudioTrack:
        case MediaType.VideoTrack:
          database.getMedia(client, media._id, true);
          break;
        case MediaType.Playlist:
        case MediaType.Album:
        case MediaType.Collection:
          playlist.set({
            id: media._id,
            name: media.name,
            mediaType: media.mediaType,
            offsetID: ""
          });
          break;
      }
    }}
  >
    <div id="Graphic" class="flex items-center">
      {#if showSelect}
        <div class="p-2">
          <Checkbox
            id="select"
            bind:checked={selected}
            on:click={(e) => {
              dispatch("select");
              e.stopPropagation();
            }}
          />
        </div>
      {/if}
      <div class="flex h-14 w-14 items-center justify-center" role="presentation">
        <img class=" object-contain" src={getCoverArt()} alt="Collection Art" />
      </div>
    </div>
    <div class="flex-grow pl-2 text-left">
      <div id="PrimaryText" class="flex flex-row items-center gap-2">
        <i class="material-icons text-zinc-800 dark:text-zinc-200">{mediaIcon}</i>
        <p class="text-zinc-800 dark:text-zinc-200">{media.name}</p>
      </div>
      <p id="SecondaryText" class="text-xs text-zinc-400">
        {media.metadata.find((e) => e.name === "artist")?.value || ""}
      </p>
    </div>
    <div id="Meta" class="flex items-center">
      <i class="material-icons text-zinc-800 dark:text-zinc-200"
        >{database.isLocal(media._id) ? "storage" : ""}</i
      >
      {#if $playlist.id !== IDQuickPlay}
        <Tooltip.Root openDelay={200}>
          <Tooltip.Trigger
            on:click={(e) => {
              e.stopPropagation();
              database.addQuickPlay({ mediaID: [media._id] });
            }}
            class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-600 dark:hover:bg-zinc-400"
          >
            <i class="material-icons ml-auto text-zinc-800 dark:text-zinc-200"> add_to_queue </i>
          </Tooltip.Trigger>
          <Tooltip.Content side="bottom" class="rounded bg-black/70 p-2 text-xs text-white"
            >Add To Quick Play</Tooltip.Content
          >
        </Tooltip.Root>
      {:else}
        <Tooltip.Root openDelay={200}>
          <Tooltip.Trigger>
            <Button.Root
              class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
              on:click={() =>
                database.deleteCollection(client, {
                  mediaID: [media._id],
                  collectionID: IDQuickPlay
                })}
            >
              <i class="material-icons ml-auto text-zinc-800 dark:text-zinc-200">
                remove_from_queue
              </i>
            </Button.Root>
          </Tooltip.Trigger>
          <Tooltip.Content side="bottom" class="rounded bg-black/70 p-2 text-xs text-white"
            >Remove from quick play</Tooltip.Content
          >
        </Tooltip.Root>
      {/if}
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        on:click={(e) => {
          editMedia.set([media]);
          appDrawerOpen.set(true);
          e.stopPropagation();
        }}
      >
        <i class="material-icons text-zinc-800 dark:text-zinc-200"> menu </i>
      </Button.Root>
    </div></Button.Root
  >
</li>
<Separator.Root class="border-b-2 border-zinc-600" />
