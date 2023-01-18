<script lang="ts">
  import { queryStore, mutationStore, getContextClient } from "@urql/svelte";
  import type { OperationResultStore } from "@urql/svelte/dist/types/common";
  import Waypoint from "svelte-waypoint";
  import AppMediaListItem from "./AppMediaListItem.svelte";
  import CircularProgress from "@smui/circular-progress";
  import IconButton from "@smui/icon-button";
  import Button from "@smui/button";
  import List, { Subheader } from "@smui/list";
  import { flip } from "svelte/animate";

  import {
    dndzone,
    overrideItemIdKeyNameBeforeInitialisingDndZones,
    type DndEvent,
  } from "svelte-dnd-action";

  import {
    playlist,
    getMedia,
    toggleNextMedia,
    togglePrevMedia,
    currentMedia,
    editMedia,
    openInfo,
    appDrawerOpen,
  } from "./AppStore";

  import {
    getMediaQuery,
    getPlaylistMediaQuery,
    reorderPlaylistMutation,
  } from "../graphql";

  import {
    emptyMedia,
    type GetPlaylistMediaData,
    type GetPlaylistMediaVars,
    type Media,
    MediaType,
    type ReorderPlaylistMutationData,
    type ReorderPlaylistMutationVars,
    type GetMediaQueryData,
    type GetMediaQueryVars,
  } from "../interfaces/media";

  export let style: any = undefined;
  const client = getContextClient();
  let infoMedia: Media[] = [];
  let showSelect = false;
  let dragDisabled = true;
  let getPlaylistMediaResult: OperationResultStore<
    GetPlaylistMediaData,
    GetPlaylistMediaVars
  >;
  let listItems: Media[];
  let diskHeads: { head: string; idx: number }[];
  const flipDurationMs = 200;
  let getMediaResult: OperationResultStore<
    GetMediaQueryData,
    GetMediaQueryVars
  >;

  overrideItemIdKeyNameBeforeInitialisingDndZones("_id");

  $: getMediaResult = queryStore<GetMediaQueryData, GetMediaQueryVars>({
    client,
    query: getMediaQuery,
    variables: { mediaID: $playlist.id },
  });

  $: getPlaylistMediaResult = queryStore<
    GetPlaylistMediaData,
    GetPlaylistMediaVars
  >({
    client,
    query: getPlaylistMediaQuery,
    variables: {
      playlist: {
        id: $playlist.id,
        name: $playlist.name,
        mediaType: $playlist.mediaType,
      },
      limit: 10,
      mediaID: $playlist.offsetID,
      reset: $playlist.reset,
    },
  });

  const refetchPlaylistMedia = () => {
    queryStore<GetPlaylistMediaData, GetPlaylistMediaVars>({
      client,
      query: getPlaylistMediaQuery,
      variables: {
        playlist: {
          id: $playlist.id,
          name: $playlist.name,
          mediaType: $playlist.mediaType,
        },
        limit: 10,
        mediaID: "",
        reset: true,
      },
    });
  };

  $: if (
    $getPlaylistMediaResult &&
    !$getPlaylistMediaResult.fetching &&
    $getPlaylistMediaResult.data
  ) {
    listItems = $getPlaylistMediaResult.data.getPlaylistMedia.slice();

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
  }

  $: if (
    ($togglePrevMedia || $toggleNextMedia) &&
    $getPlaylistMediaResult.data
  ) {
    if ($togglePrevMedia) {
      const mIdx = $getPlaylistMediaResult.data.getPlaylistMedia.findIndex(
        (e: Media) => e._id === $currentMedia._id
      );
      if (mIdx > 0) {
        const prevMedia: Media =
          $getPlaylistMediaResult.data.getPlaylistMedia[mIdx - 1];
        if (prevMedia) getMedia(client, prevMedia._id);
      }
      togglePrevMedia.set(false);
    }

    if ($toggleNextMedia) {
      const mIdx = $getPlaylistMediaResult.data.getPlaylistMedia.findIndex(
        (e: Media) => e._id === $currentMedia._id
      );
      if (mIdx < $getPlaylistMediaResult.data.getPlaylistMedia.length) {
        const nextMedia: Media =
          $getPlaylistMediaResult.data.getPlaylistMedia[mIdx + 1];
        if (nextMedia) getMedia(client, nextMedia._id);
      }
      toggleNextMedia.set(false);
    }
  }

  const handleOpenInfo = (item: Media[]) => {
    editMedia.set(infoMedia);
    openInfo.set(true);
  };

  const handleConsider = (evt: CustomEvent<DndEvent<Media>>) => {
    console.log("considering");
    listItems = evt.detail.items;
  };

  const handleOnDragEnd = (evt: CustomEvent<DndEvent<Media>>) => {
    listItems = evt.detail.items;

    if (
      [MediaType.Playlist, MediaType.Collection].includes($playlist.mediaType)
    ) {
      const media: Media[] = $getPlaylistMediaResult.data.getPlaylistMedia;
      if (media) {
        const srcIdx = media.findIndex((m) => m._id === evt.detail.info.id);
        const destIdx = evt.detail.items.findIndex(
          (m: Media) => m._id === evt.detail.info.id
        );
        const pIdx = media[destIdx].parents.findIndex(
          (p) => p.parent._id === $playlist.id
        );

        if (srcIdx > -1 && destIdx > -1 && pIdx > -1) {
          mutationStore<
            ReorderPlaylistMutationData,
            ReorderPlaylistMutationVars
          >({
            client,
            query: reorderPlaylistMutation,
            variables: {
              playlist: {
                id: $playlist.id,
                name: $playlist.name,
                mediaType: $playlist.mediaType,
              },
              mediaID: evt.detail.info.id,
              destinationOrder: media[destIdx].parents[pIdx].order,
              after: srcIdx < destIdx,
            },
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

    $getPlaylistMediaResult.data.getPlaylistMedia.forEach((m) => {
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
        <IconButton class="material-icons" on:click={refetchPlaylistMedia}>
          refresh
        </IconButton>
        <IconButton
          class="material-icons"
          on:click={() => {
            editMedia.set([
              $getMediaResult &&
              !$getMediaResult.fetching &&
              $getMediaResult.data
                ? $getMediaResult.data.getMedia
                : emptyMedia,
            ]);
            appDrawerOpen.set(true);
          }}
        >
          menu
        </IconButton>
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
          <IconButton
            class="material-icons"
            on:click={() => handleOpenInfo(infoMedia)}
          >
            more_vert
          </IconButton>
        {/if}
      </div>
    </Subheader>
    {#if $getPlaylistMediaResult && $getPlaylistMediaResult.fetching}
      <CircularProgress style="height: 32px; width: 32px;" indeterminate />
    {:else if $getPlaylistMediaResult && !$getPlaylistMediaResult.fetching && $getPlaylistMediaResult.data}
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
      {#if $getPlaylistMediaResult && !$getPlaylistMediaResult.fetching && $getPlaylistMediaResult.data}
        <Waypoint
          once={false}
          on:enter={() => {
            playlist.set({
              id: $playlist.id,
              name: $playlist.name,
              mediaType: $playlist.mediaType,
              offsetID:
                $getPlaylistMediaResult.data.getPlaylistMedia.slice(-1)[0]._id,
              reset: false,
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
