<script lang="ts">
  import { type Media, MediaType, IDQuickPlay } from "../interfaces/media";
  import { editMedia, appDrawerOpen, MediaListStore, collectionStack } from "./AppStore.svelte";
  import { Button, Separator, Tooltip } from "bits-ui";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import CachedImage from "./CachedImage.svelte";
  import UnknownMusic from "../assets/img/unknown_music.png";
  import UnknownVideo from "../assets/img/unknown_video.png";
  import UnknownCollection from "../assets/img/unknown_collection.png";

  interface Props {
    media: Media;
    selected: boolean;
    showSelect: boolean;
    onselect?: (value: boolean) => void;
    onstartdrag?: (event: any) => void;
    onstopdrag?: (event: any) => void;
  }

  let {
    media,
    selected = false,
    showSelect,
    onselect = (value: boolean) => {},
    onstartdrag = (event: any) => {},
    onstopdrag = (event: any) => {}
  }: Props = $props();

  let mediaIcon: string = $derived(
    {
      [MediaType.AudioTrack]: "audiotrack",
      [MediaType.VideoTrack]: "movie",
      [MediaType.Playlist]: "perm_media",
      [MediaType.Collection]: "perm_media",
      [MediaType.Album]: "album",
      [MediaType.YouTube]: "movie"
    }[media.mediaType]
  );

  let trackNumber: number | undefined = $derived(
    $collectionStack.currentScreen.playlist.mediaType === MediaType.Album
      ? media.metadata.find((e) => e.name === "mediaNumber")?.value
      : undefined
  );

  let coverArt: string = $derived.by(() => {
    if (media.artwork.length) return media.artwork[0];
    else if (media.mediaType === MediaType.AudioTrack) return UnknownMusic;
    else if (media.mediaType === MediaType.VideoTrack) return UnknownVideo;
    else return UnknownCollection;
  });

</script>

<li
  onmousedown={onstartdrag}
  ontouchstart={onstartdrag}
  onmouseup={onstopdrag}
  ontouchend={onstopdrag}
  role="presentation"
  class="relative w-full">
  <Button.Root
    class="flex w-full flex-row items-center px-1 py-2 hover:bg-zinc-200 dark:hover:bg-zinc-600"
    onclick={() => {
      switch (media.mediaType) {
        case MediaType.AudioTrack:
        case MediaType.VideoTrack:
          MediaListStore.getMedia(media._id, true);
          break;
        case MediaType.Playlist:
        case MediaType.Album:
        case MediaType.Collection:
          collectionStack.add({
            id: media._id,
            name: media.name,
            mediaType: media.mediaType,
            offsetID: ""
          });

          break;
      }
    }}>
    <div id="Graphic" class="flex items-center">
      {#if showSelect}
        <Checkbox
          class="m-2"
          id="select"
          checked={selected}
          onCheckedChange={(value) => onselect(value)}
          onclick={(e) => e.stopPropagation()} />
      {/if}
      <div class="flex h-14 w-14 items-center justify-center" role="presentation">
        <CachedImage class="h-full object-contain" src={coverArt} alt="Collection Art" />
      </div>
    </div>
    <div class="grow pl-2 text-left">
      <div id="PrimaryText" class="flex flex-row items-center gap-2">
        <i class="material-icons text-zinc-800 dark:text-zinc-200">{mediaIcon}</i>
        {#if trackNumber != null}
          <p class="text-sm tabular-nums text-zinc-400">{trackNumber}</p>
        {/if}
        <p class="text-zinc-800 dark:text-zinc-200">{media.name}</p>
      </div>
      <p id="SecondaryText" class="text-xs text-zinc-400">
        {media.metadata.find((e) => e.name === "artist")?.value || ""}
      </p>
    </div>
    <div id="Meta" class="flex items-center">
      <i class="material-icons text-zinc-800 dark:text-zinc-200"
        >{MediaListStore.isLocal(media._id) ? "storage" : ""}</i>
      {#if !$collectionStack.currentScreen.inQuickPlay(media._id)}
        <Tooltip.Root>
          <Tooltip.Trigger
            onclick={(e: MouseEvent) => {
              MediaListStore.addQuickPlay({ mediaID: [media._id] });
              e.stopPropagation();
            }}
            class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-600 dark:hover:bg-zinc-400">
            <i class="material-icons ml-auto text-zinc-800 dark:text-zinc-200"> add_to_queue </i>
          </Tooltip.Trigger>
          <Tooltip.Content side="bottom" class="rounded bg-black/70 p-2 text-xs text-white"
            >Add To Quick Play</Tooltip.Content>
        </Tooltip.Root>
      {:else}
        <Tooltip.Root>
          <Tooltip.Trigger>
            <Button.Root
              class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
              onclick={(e: MouseEvent) => {
                MediaListStore.deleteCollection({
                  mediaID: [media._id],
                  collectionID: IDQuickPlay
                });
              }}>
              <i class="material-icons ml-auto text-zinc-800 dark:text-zinc-200">
                remove_from_queue
              </i>
            </Button.Root>
          </Tooltip.Trigger>
          <Tooltip.Content side="bottom" class="rounded bg-black/70 p-2 text-xs text-white"
            >Remove from quick play</Tooltip.Content>
        </Tooltip.Root>
      {/if}
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        onclick={(e: MouseEvent) => {
          editMedia.set([media]);
          appDrawerOpen.set(true);
          e.stopPropagation();
        }}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200"> menu </i>
      </Button.Root>
    </div></Button.Root>
</li>
<Separator.Root class="border-b-2 border-zinc-600" />
