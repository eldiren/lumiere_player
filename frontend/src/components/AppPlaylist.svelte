<script lang="ts">
  import { createMediaUrlsMutation } from "../graphql";
  import { NavOperationType } from "../interfaces/navnotification";
  import Dropzone from "svelte-file-dropzone";
  import { Button, Separator } from "bits-ui";
  import { CircularProgress } from "./lumiere-ui";
  import { playlist, playlists, navNotifications, database, isDarkMode } from "./AppStore.svelte";
  import { mutationStore, getContextClient, type OperationResultStore } from "@urql/svelte";

  import {
    type CreateMediaUrlsMutationData,
    type CreateMediaUrlsMutationVars,
    MediaType,
    IDAlbums,
    IDLibrary,
    IDQuickPlay
  } from "../interfaces/media";

  const client = getContextClient();
  let createMediaUrlsResult = $state<OperationResultStore<CreateMediaUrlsMutationData>>();
  let isDragActive: boolean = $state(false);
  let filteredUploadFiles: File[] = [];

  $effect(() => {
    if ($database.initialized) {
      database.getPlaylists(client);
      if (navigator.onLine) database.sendOfflineMutations(client);
    }
  });

  const handleDrop = (e) => {
    const { acceptedFiles } = e.detail;

    const filteredUploadFiles = acceptedFiles.filter(
      (f: File) => f.name.endsWith("mp3") || f.name.endsWith("mp4")
    );
    const fileNames: string[] = filteredUploadFiles.map((f) => f.name);

    createMediaUrlsResult = mutationStore<CreateMediaUrlsMutationData, CreateMediaUrlsMutationVars>(
      {
        client,
        query: createMediaUrlsMutation,
        variables: { fileNames }
      }
    );
  };

  $effect(() => {
    if ($createMediaUrlsResult && !$createMediaUrlsResult.fetching && $createMediaUrlsResult.data) {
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
          total: 0,
          failed: false
        });
      }
    }
  });
</script>

<svelte:window
  ononline={() => {
    if ($database.initialized && navigator.onLine) database.sendOfflineMutations(client);
  }}
/>

<section class="flex flex-col">
  <ul>
    <Dropzone
      containerStyles={`
      align-items: flex-start;
      border: none;
      margin: 0px;
      padding: 0px;
      background-color: ${$isDarkMode ? "#212125" : "#a1a1aa"};
      color: white;
      ${isDragActive && "background-color: rgba(150,0,0,.2)"}`}
      on:drop={handleDrop}
      on:dragover={() => (isDragActive = true)}
      on:dragleave={() => (isDragActive = false)}
      noClick
    >
      <h2 class="py-2.5 pl-5 text-xl font-bold text-zinc-800 dark:text-zinc-200">Library</h2>
      <li class="w-full">
        <Button.Root
          class="w-full p-2 text-left text-zinc-800 hover:bg-zinc-200 dark:text-zinc-200 dark:hover:bg-zinc-600"
          onclick={() =>
            playlist.set({
              id: IDLibrary,
              name: "Library",
              mediaType: MediaType.Playlist,
              offsetID: ""
            })}>Library</Button.Root
        >
      </li>
      <Separator.Root class="w-full border-b-2 border-zinc-600" />
      <li class="w-full">
        <Button.Root
          class="w-full p-2 text-left text-zinc-800 hover:bg-zinc-200 dark:text-zinc-200 dark:hover:bg-zinc-600"
          onclick={() =>
            playlist.set({
              id: IDAlbums,
              name: "Albums",
              mediaType: MediaType.Playlist,
              offsetID: ""
            })}>Albums</Button.Root
        >
      </li>
      <Separator.Root class="w-full border-b-2 border-zinc-600" />
      <li class="w-full">
        <Button.Root
          class="w-full p-2 text-left text-zinc-800 hover:bg-zinc-200 dark:text-zinc-200 dark:hover:bg-zinc-600"
          onclick={() =>
            playlist.set({
              id: IDQuickPlay,
              name: "Quick Play",
              mediaType: MediaType.Playlist,
              offsetID: ""
            })}>Quick Play</Button.Root
        >
      </li>
    </Dropzone>
    <div class="mt-4 flex flex-row items-center">
      <h2 class="py-2.5 pl-5 text-xl font-bold text-zinc-800 dark:text-zinc-200">Playlists</h2>
      {#if $playlists.fetching}
        <CircularProgress
          size={32}
          strokeWidth={5}
          color="#e4e4e7"
          bgColor="#00000000"
          class="p-2"
          indeterminate
        />
      {/if}
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        onclick={() => database.refreshPlaylists(client)}
      >
        <i class="material-icons text-zinc-800 dark:text-zinc-200">refresh </i>
      </Button.Root>
    </div>
    {#if $playlists.data.length}
      {#each $playlists.data as p}
        <li class="w-full">
          <Button.Root
            class="w-full p-2 text-left text-zinc-800 hover:bg-zinc-200 dark:text-zinc-200 dark:hover:bg-zinc-600"
            onclick={() =>
              playlist.set({
                id: p._id,
                name: p.name,
                mediaType: p.mediaType,
                offsetID: ""
              })}>{p.name}</Button.Root
          >
        </li>
        <Separator.Root class="border-b-2 border-zinc-600" />
      {/each}
    {:else}
      <p class="text-zinc-800 dark:text-zinc-200">No Playlists</p>
    {/if}
  </ul>
</section>
