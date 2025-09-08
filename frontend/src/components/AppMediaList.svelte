<script lang="ts">
  import { getContextClient } from "@urql/svelte";
  import AppMediaListItem from "./AppMediaListItem.svelte";
  import { CircularProgress } from "./lumiere-ui";
  import { Button } from "bits-ui";
  import { flip } from "svelte/animate";
  import { MediaType, type Media, IDQuickPlay } from "../interfaces/media";
  import { viewport } from "../utils/useViewportAction";

  import {
    dndzone,
    overrideItemIdKeyNameBeforeInitialisingDndZones,
    type DndEvent
  } from "svelte-dnd-action";

  import {
    playlist,
    toggleNextMedia,
    togglePrevMedia,
    currentMedia,
    editMedia,
    openInfo,
    appDrawerOpen,
    database,
    mediaListHead,
    mediaList,
    isPlaylistEnd
  } from "./AppStore";

  export let style: any = undefined;

  let infoMedia: Media[] = [];
  let showSelect = false;
  let dragDisabled = true;
  let listItems: Media[];
  let diskHeads: { head: string; idx: number }[];

  const client = getContextClient();
  const flipDurationMs = 200;

  overrideItemIdKeyNameBeforeInitialisingDndZones("_id");

  $: if ($database.initialized) {
    database.getPlaylistMedia(client, {
      playlist: {
        id: $playlist.id,
        name: $playlist.name,
        mediaType: $playlist.mediaType
      },
      limit: 10,
      mediaID: $playlist.offsetID
    });
  }

  $: $mediaList, updateList();

  const updateList = () => {
    listItems = $mediaList.data.slice();

    diskHeads = [];

    if ($playlist.mediaType === MediaType.Album) {
      let oldDiskNumber = -1;

      listItems.forEach((mItem, idx) => {
        let dIdx = mItem.metadata.findIndex((m) => m.name === "diskNumber");
        let dnIdx = mItem.metadata.findIndex((m) => m.name === "diskName");

        if (dIdx > -1) {
          const diskNumber = mItem.metadata[dIdx].value;
          if (diskNumber !== oldDiskNumber) {
            oldDiskNumber = diskNumber;
            dnIdx > -1
              ? diskHeads.push({ head: mItem.metadata[dnIdx].value, idx })
              : diskHeads.push({ head: `Disk ${diskNumber}`, idx });
          }
        }
      });
    }
  };

  $: if ($togglePrevMedia || $toggleNextMedia) {
    if ($togglePrevMedia) {
      const mIdx = $mediaList.data.findIndex((e: Media) => e._id === $currentMedia._id);
      if (mIdx > 0) {
        const prevMedia: Media = $mediaList.data[mIdx - 1];
        if (prevMedia) database.getMedia(client, prevMedia._id, true);
      }
      togglePrevMedia.set(false);
    }

    if ($toggleNextMedia) {
      const mIdx = $mediaList.data.findIndex((e: Media) => e._id === $currentMedia._id);
      if (mIdx < $mediaList.data.length) {
        const nextMedia: Media = $mediaList.data[mIdx + 1];
        if (nextMedia) database.getMedia(client, nextMedia._id, true);
      }
      toggleNextMedia.set(false);
    }
  }

  const handleOpenInfo = () => {
    editMedia.set(infoMedia);
    openInfo.set(true);
  };

  const handleConsider = (evt: CustomEvent<DndEvent<Media>>) => {
    listItems = evt.detail.items;
  };

  const handleOnDragEnd = (evt: CustomEvent<DndEvent<Media>>) => {
    listItems = evt.detail.items;

    if ([MediaType.Playlist, MediaType.Collection].includes($playlist.mediaType)) {
      const media: Media[] = $mediaList.data;
      if (media) {
        const srcIdx = media.findIndex((m) => m._id === evt.detail.info.id);
        const destIdx = evt.detail.items.findIndex((m: Media) => m._id === evt.detail.info.id);
        const pIdx = media[destIdx].parents.findIndex((p) => p.parent._id === $playlist.id);

        if (srcIdx > -1 && destIdx > -1) {
          if ($playlist.id === IDQuickPlay)
            database.reorderQuickPlay({
              mediaID: evt.detail.info.id,
              destinationIdx: destIdx,
              after: srcIdx < destIdx
            });
          else if (pIdx > -1)
            database.reorderPlaylist(client, {
              playlist: {
                id: $playlist.id,
                name: $playlist.name,
                mediaType: $playlist.mediaType
              },
              mediaID: evt.detail.info.id,
              destinationOrder: media[destIdx].parents[pIdx].order,
              after: srcIdx < destIdx
            });
        }
      }
    }

    dragDisabled = true;
  };

  const handleSelect = (media: Media) => {
    let mSelected = infoMedia.slice();
    const mIdx = mSelected.findIndex((m) => m._id === media._id);

    if (mIdx > -1) mSelected = mSelected.filter((m) => m._id !== media._id);
    else mSelected.push(media);

    infoMedia = mSelected;
  };

  const handleSelectAll = () => {
    let mSelected: Media[] = [];

    $mediaList.data.forEach((m) => {
      mSelected.push(m);
    });

    infoMedia = mSelected;
  };

  $: if (!showSelect) infoMedia = [];

  const startDrag = () => {
    dragDisabled = false;
  };
  const stopDrag = () => {
    dragDisabled = true;
  };

  const diskHead = (idx: number): string => {
    const hIdx = diskHeads.findIndex((h) => h.idx === idx);

    return hIdx > -1 ? diskHeads[hIdx].head : "";
  };
</script>

<section class="flex flex-col" style={`${style}`}>
  <div
    id="Subheader"
    class="sticky top-0 flex items-center justify-between bg-zinc-700 p-2 dark:bg-black"
    style="z-index: 1;"
  >
    <div class="flex flex-row items-center">
      <p class="text-zinc-800 dark:text-zinc-200">{$playlist.name}</p>
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        on:click={() => {
          database.refreshPlaylistMedia(client, {
            playlist: {
              id: $playlist.id,
              name: $playlist.name,
              mediaType: $playlist.mediaType
            },
            limit: 10,
            mediaID: ""
          });
        }}
      >
        <i class="material-icons text-zinc-800 dark:text-zinc-200"> refresh </i>
      </Button.Root>
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        on:click={() => {
          editMedia.set($mediaListHead ? [$mediaListHead] : []);
          appDrawerOpen.set(true);
        }}
      >
        <i class="material-icons text-zinc-800 dark:text-zinc-200"> menu </i>
      </Button.Root>
      {#if $mediaList.fetching}
        <CircularProgress
          size={32}
          strokeWidth={4}
          color="#e4e4e7"
          bgColor="#00000000"
          indeterminate
        />
      {/if}
      {#if showSelect}
        <Button.Root
          class="rounded-sm bg-zinc-400 px-4 py-1 hover:bg-zinc-400/85"
          on:click={() => handleSelectAll()}
        >
          <p class="text-zinc-800 dark:text-zinc-200">Select All</p>
        </Button.Root>
      {/if}
    </div>
    <div class="buttonContainer">
      <Button.Root
        class="rounded-sm bg-zinc-400 px-4 py-1 hover:bg-zinc-400/85"
        on:click={() => (showSelect = !showSelect)}
      >
        {#if showSelect}
          <p class="text-zinc-800 dark:text-zinc-200">Cancel</p>
        {:else}
          <p class="text-zinc-800 dark:text-zinc-200">Select</p>
        {/if}
      </Button.Root>
      {#if showSelect}
        <Button.Root on:click={handleOpenInfo}
          ><i class="material-icons text-zinc-800 dark:text-zinc-200"> more_vert </i></Button.Root
        >
      {/if}
    </div>
  </div>
  <ul>
    {#if $mediaList.data.length}
      <div
        id="mediaList"
        data-id="mediaList"
        use:dndzone={{
          items: listItems,
          dragDisabled,
          flipDurationMs
        }}
        on:consider={handleConsider}
        on:finalize={handleOnDragEnd}
      >
        {#each listItems as media, idx (media._id)}
          <div animate:flip={{ duration: flipDurationMs }}>
            {#if diskHead(idx)}
              <p class="text-zinc-800 dark:text-zinc-200">{diskHead(idx)}</p>
            {/if}
            <AppMediaListItem
              {media}
              selected={infoMedia.findIndex((m) => m._id === media._id) > -1}
              on:select={() => handleSelect(media)}
              on:startDrag={startDrag}
              on:stopDrag={stopDrag}
              {showSelect}
            />
          </div>
        {/each}
      </div>
      {#if $mediaList.data.length && !$mediaList.fetching && !$isPlaylistEnd}
        <div
          use:viewport
          on:enter={() => {
            playlist.set({
              id: $playlist.id,
              name: $playlist.name,
              mediaType: $playlist.mediaType,
              offsetID: $mediaList.data.slice(-1)[0]._id
            });
          }}
        ></div>
      {/if}
    {:else}
      <p class="p-4 text-zinc-800 dark:text-zinc-200">No Media</p>
    {/if}
  </ul>
</section>
