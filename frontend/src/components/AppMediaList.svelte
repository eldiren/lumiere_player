<script lang="ts">
  import { getContextClient } from "@urql/svelte";
  import Waypoint from "svelte-waypoint";
  import AppMediaListItem from "./AppMediaListItem.svelte";
  import CircularProgress from "@smui/circular-progress";
  import IconButton from "@smui/icon-button";
  import Button from "@smui/button";
  import List, { Subheader } from "@smui/list";
  import { flip } from "svelte/animate";
  import { MediaType, type Media, IDQuickPlay } from "../interfaces/media";

  import {
    dndzone,
    overrideItemIdKeyNameBeforeInitialisingDndZones,
    type DndEvent,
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
    isPlaylistEnd,
  } from "./AppStore";

  export let style: any = undefined;
  const client = getContextClient();
  let infoMedia: Media[] = [];
  let showSelect = false;
  let dragDisabled = true;
  let listItems: Media[];
  let diskHeads: { head: string; idx: number }[];
  const flipDurationMs = 200;

  overrideItemIdKeyNameBeforeInitialisingDndZones("_id");

  $: if ($database.initialized) {
    database.getPlaylistMedia(client, {
      playlist: {
        id: $playlist.id,
        name: $playlist.name,
        mediaType: $playlist.mediaType,
      },
      limit: 10,
      mediaID: $playlist.offsetID,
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
      const mIdx = $mediaList.data.findIndex(
        (e: Media) => e._id === $currentMedia._id
      );
      if (mIdx > 0) {
        const prevMedia: Media = $mediaList.data[mIdx - 1];
        if (prevMedia) database.getMedia(client, prevMedia._id, true);
      }
      togglePrevMedia.set(false);
    }

    if ($toggleNextMedia) {
      const mIdx = $mediaList.data.findIndex(
        (e: Media) => e._id === $currentMedia._id
      );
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

    if (
      [MediaType.Playlist, MediaType.Collection].includes($playlist.mediaType)
    ) {
      const media: Media[] = $mediaList.data;
      if (media) {
        const srcIdx = media.findIndex((m) => m._id === evt.detail.info.id);
        const destIdx = evt.detail.items.findIndex(
          (m: Media) => m._id === evt.detail.info.id
        );
        const pIdx = media[destIdx].parents.findIndex(
          (p) => p.parent._id === $playlist.id
        );

        if (srcIdx > -1 && destIdx > -1) {
          if ($playlist.id === IDQuickPlay)
            database.reorderQuickPlay({
              mediaID: evt.detail.info.id,
              destinationIdx: destIdx,
              after: srcIdx < destIdx,
            });
          else if (pIdx > -1)
            database.reorderPlaylist(client, {
              playlist: {
                id: $playlist.id,
                name: $playlist.name,
                mediaType: $playlist.mediaType,
              },
              mediaID: evt.detail.info.id,
              destinationOrder: media[destIdx].parents[pIdx].order,
              after: srcIdx < destIdx,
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

<div style={`${style} display: flex; flex-direction: column`}>
  <List twoLine avatarList>
    <Subheader
      style="display: flex; justify-content: space-between; position:sticky; top: 0; z-index: 1; background-color:black; margin:0; align-items: center;"
    >
      <div class="buttonContainer">
        <div>{$playlist.name}</div>
        <IconButton
          class="material-icons"
          on:click={() => {
            database.refreshPlaylistMedia(client, {
              playlist: {
                id: $playlist.id,
                name: $playlist.name,
                mediaType: $playlist.mediaType,
              },
              limit: 10,
              mediaID: "",
            });
          }}
        >
          refresh
        </IconButton>
        <IconButton
          class="material-icons"
          on:click={() => {
            editMedia.set($mediaListHead ? [$mediaListHead] : []);
            appDrawerOpen.set(true);
          }}
        >
          menu
        </IconButton>
        {#if $mediaList.fetching}
          <CircularProgress style="height: 32px; width: 32px;" indeterminate />
        {/if}
        {#if showSelect}
          <Button variant="raised" on:click={() => handleSelectAll()}>
            <p>Select All</p>
          </Button>
        {/if}
      </div>
      <div class="buttonContainer">
        <Button variant="raised" on:click={() => (showSelect = !showSelect)}>
          {#if showSelect}
            <p>Cancel</p>
          {:else}
            <p>Select</p>
          {/if}
        </Button>
        {#if showSelect}
          <IconButton class="material-icons" on:click={handleOpenInfo}>
            more_vert
          </IconButton>
        {/if}
      </div>
    </Subheader>
    {#if $mediaList.data.length}
      <div
        use:dndzone={{
          items: listItems,
          dragDisabled,
          flipDurationMs,
        }}
        on:consider={handleConsider}
        on:finalize={handleOnDragEnd}
      >
        {#each listItems as media, idx (media._id)}
          <div animate:flip={{ duration: flipDurationMs }}>
            {#if diskHead(idx)}
              <p>{diskHead(idx)}</p>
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
        <Waypoint
          once={false}
          on:enter={() => {
            playlist.set({
              id: $playlist.id,
              name: $playlist.name,
              mediaType: $playlist.mediaType,
              offsetID: $mediaList.data.slice(-1)[0]._id,
            });
          }}
        />
      {/if}
    {:else}
      <p>No Media</p>
    {/if}
  </List>
</div>

<style>
  .buttonContainer {
    display: flex;
    align-items: center;
    flex-direction: row;
  }
</style>
