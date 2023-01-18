<script lang="ts">
  import { createMediaUrlsMutation, getPlaylistsQuery } from "../graphql";
  import { mutationStore, queryStore, getContextClient } from "@urql/svelte";
  import type { OperationResultStore } from "@urql/svelte/dist/types/common";
  import { NavOperationType } from "../interfaces/navnotification";
  import { playlist, navNotifications } from "./AppStore";
  import List, { Item, Text } from "@smui/list";
  import Dropzone from "svelte-file-dropzone";
  import IconButton from "@smui/icon-button";
  import CircularProgress from "@smui/circular-progress";
  import Separator from "@smui/list/src/Separator.svelte";

  import {
    type CreateMediaUrlsMutationData,
    type CreateMediaUrlsMutationVars,
    type GetPlaylistsData,
    type GetPlaylistsVars,
    MediaType,
  } from "../interfaces/media";

  const client = getContextClient();
  let createMediaUrlsResult: OperationResultStore<CreateMediaUrlsMutationData>;
  let isDragActive: boolean = false;
  let filteredUploadFiles: File[] = [];

  const getPlaylistsResult = queryStore<GetPlaylistsData, GetPlaylistsVars>({
    client: getContextClient(),
    query: getPlaylistsQuery,
  });

  const refetchPlaylist = () => {
    queryStore<GetPlaylistsData, GetPlaylistsVars>({
      client: getContextClient(),
      query: getPlaylistsQuery,
      requestPolicy: "network-only",
    });
  };

  const handleDrop = (e) => {
    const { acceptedFiles } = e.detail;

    const filteredUploadFiles = acceptedFiles.filter(
      (f: File) => f.name.endsWith("mp3") || f.name.endsWith("mp4")
    );
    const fileNames: string[] = filteredUploadFiles.map((f) => f.name);

    createMediaUrlsResult = mutationStore<
      any,
      CreateMediaUrlsMutationData,
      CreateMediaUrlsMutationVars
    >({
      client,
      query: createMediaUrlsMutation,
      variables: { fileNames },
    });
  };

  $: if (
    $createMediaUrlsResult &&
    !$createMediaUrlsResult.fetching &&
    $createMediaUrlsResult.data
  ) {
    const signedUrls: string[] = $createMediaUrlsResult.data.createMediaUrls;

    for (let i in filteredUploadFiles) {
      navNotifications.addNavNotification({
        id: crypto.randomUUID(),
        operation: NavOperationType.Upload,
        note: `Uploading ${filteredUploadFiles[i].name}`,
        file: filteredUploadFiles[i],
        url: signedUrls[i],
        completed: false,
        loaded: 0,
        progress: 0,
        total: 0,
      });
    }
  }
</script>

<div class="display:flex; flex-direction: column">
  <List>
    <Dropzone
      containerStyles={`
      align-items: flex-start;
      border: none;
      background-color: var(--mdc-theme-surface, #212125);
      color: var(--mdc-theme-text-primary-on-background, white);
      ${isDragActive && "background-color: rgba(150,0,0,.2)"}`}
      on:drop={handleDrop}
      on:dragover={() => (isDragActive = true)}
      on:dragleave={() => (isDragActive = false)}
      noClick
    >
      <h2 class="heading">Library</h2>
      <Item
        on:click={() =>
          playlist.set({
            id: "000000000000000000000000",
            name: "Library",
            mediaType: MediaType.Playlist,
            offsetID: "",
            reset: false,
          })}
      >
        Library
      </Item>
      <Separator />
      <Item
        on:click={() =>
          playlist.set({
            id: "000000000000000000000000",
            name: "Albums",
            mediaType: MediaType.Playlist,
            offsetID: "",
            reset: false,
          })}
      >
        Albums
      </Item>
      <Separator />
      <Item
        on:click={() =>
          playlist.set({
            id: "000000000000000000000000",
            name: "videos",
            mediaType: MediaType.Playlist,
            offsetID: "",
            reset: false,
          })}
      >
        Videos
      </Item>
    </Dropzone>
    <div style="display: flex; align-items: center; flex-direction: row">
      <h5 class="heading" style="padding: 10px; margin: 0">Playlists</h5>
      <IconButton class="material-icons" on:click={refetchPlaylist}>
        refresh
      </IconButton>
    </div>
    {#if $getPlaylistsResult && $getPlaylistsResult.fetching}
      <CircularProgress style="height: 32px; width: 32px;" indeterminate />
    {:else if $getPlaylistsResult && !$getPlaylistsResult.fetching && $getPlaylistsResult.data}
      {#each $getPlaylistsResult.data.getPlaylists as p}
        <Item
          on:click={() =>
            playlist.set({
              id: p._id,
              name: p.name,
              mediaType: p.mediaType,
              offsetID: "",
              reset: false,
            })}
        >
          <Text>{p.name}</Text>
        </Item>
        <Separator />
      {/each}
    {:else}
      <p>No Playlists</p>
    {/if}
  </List>
</div>

<style>
  .heading {
    padding: 10px 0px 10px 20px;
    margin: 0;
  }
</style>
