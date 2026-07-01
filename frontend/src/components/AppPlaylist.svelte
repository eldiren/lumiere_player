<script lang="ts">
  import { createMediaUrlsMutation } from "../graphql";
  import { NavOperationType } from "../interfaces/navnotification";
  import Dropzone from "svelte-file-dropzone";
  import { Button, Separator } from "bits-ui";
  import { CircularProgress } from "./lumiere-ui";
  import { fetchGraphQL } from "../utils/fetchGraphQL";

  import {
    navNotifications,
    isDarkMode,
    MediaListStore,
    collectionStack,
    activeView,
    currentUser
  } from "./AppStore.svelte";

  import {
    type CreateMediaUrlsMutationData,
    type CreateMediaUrlsMutationVars,
    type PlaylistClient,
    MediaType,
    IDAlbums,
    IDLibrary,
    IDQuickPlay,
    IDTrash
  } from "../interfaces/media";

  interface Props {
    class?: string;
    style?: string;
  }

  let { style, class: className }: Props = $props();

  let isDragActive: boolean = $state(false);
  let filteredUploadFiles: File[] = [];
  let database = new MediaListStore();

  // Switch the right-hand pane back to the media list and open a playlist.
  const goToPlaylist = (playlist: PlaylistClient) => {
    activeView.set("media");
    collectionStack.reset(playlist);
  };

  $effect(() => {
    database.getPlaylists();
    if (navigator.onLine) MediaListStore.sendOfflineMutations();
  });

  const handleDrop = (e) => {
    const { acceptedFiles } = e.detail;

    const filteredUploadFiles = acceptedFiles.filter(
      (f: File) => f.name.endsWith("mp3") || f.name.endsWith("mp4")
    );
    const fileNames: string[] = filteredUploadFiles.map((f) => f.name);

    fetchGraphQL<CreateMediaUrlsMutationData, CreateMediaUrlsMutationVars>(
      createMediaUrlsMutation,
      {
        fileNames
      }
    ).then((res) => {
      if (res) {
        const signedUrls: string[] = res.createMediaUrls;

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
  };
</script>

<svelte:window
  ononline={() => {
    if (navigator.onLine) MediaListStore.sendOfflineMutations();
  }} />

<section class={className} {style}>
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
      noClick>
      <h2 class="py-2.5 pl-5 text-xl font-bold text-zinc-800 dark:text-zinc-200">Library</h2>
      <li class="w-full">
        <Button.Root
          class="w-full p-2 text-left text-zinc-800 hover:bg-zinc-200 dark:text-zinc-200 dark:hover:bg-zinc-600"
          onclick={() =>
            goToPlaylist({
              id: IDLibrary,
              name: "Library",
              mediaType: MediaType.Playlist,
              offsetID: ""
            })}>Library</Button.Root>
      </li>
      <Separator.Root class="w-full border-b-2 border-zinc-600" />
      <li class="w-full">
        <Button.Root
          class="w-full p-2 text-left text-zinc-800 hover:bg-zinc-200 dark:text-zinc-200 dark:hover:bg-zinc-600"
          onclick={() =>
            goToPlaylist({
              id: IDAlbums,
              name: "Albums",
              mediaType: MediaType.Playlist,
              offsetID: ""
            })}>Albums</Button.Root>
      </li>
      <Separator.Root class="w-full border-b-2 border-zinc-600" />
      <li class="w-full">
        <Button.Root
          class="w-full p-2 text-left text-zinc-800 hover:bg-zinc-200 dark:text-zinc-200 dark:hover:bg-zinc-600"
          onclick={() =>
            goToPlaylist({
              id: IDQuickPlay,
              name: "Quick Play",
              mediaType: MediaType.Playlist,
              offsetID: ""
            })}>Quick Play</Button.Root>
      </li>
      <Separator.Root class="w-full border-b-2 border-zinc-600" />
      <li class="w-full">
        <Button.Root
          class="w-full p-2 text-left text-zinc-800 hover:bg-zinc-200 dark:text-zinc-200 dark:hover:bg-zinc-600"
          onclick={() => activeView.set("recommendations")}>Recommendations</Button.Root>
      </li>
      {#if $currentUser.isAdmin}
        <Separator.Root class="w-full border-b-2 border-zinc-600" />
        <li class="w-full">
          <Button.Root
            class="w-full p-2 text-left text-zinc-800 hover:bg-zinc-200 dark:text-zinc-200 dark:hover:bg-zinc-600"
            onclick={() =>
              goToPlaylist({
                id: IDTrash,
                name: "Recently Deleted",
                mediaType: MediaType.Playlist,
                offsetID: ""
              })}>Recently Deleted</Button.Root>
        </li>
      {/if}
    </Dropzone>
    <div class="mt-4 flex flex-row items-center">
      <h2 class="py-2.5 pl-5 text-xl font-bold text-zinc-800 dark:text-zinc-200">Playlists</h2>
      {#if database.fetching}
        <CircularProgress
          size={32}
          strokeWidth={5}
          color="#e4e4e7"
          bgColor="#00000000"
          class="p-2"
          indeterminate />
      {/if}
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        onclick={() => database.refreshPlaylists()}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200">refresh </i>
      </Button.Root>
    </div>
    {#if database.data.length}
      {#each database.data as p}
        <li class="w-full">
          <Button.Root
            class="w-full p-2 text-left text-zinc-800 hover:bg-zinc-200 dark:text-zinc-200 dark:hover:bg-zinc-600"
            onclick={() =>
              goToPlaylist({
                id: p._id,
                name: p.name,
                mediaType: p.mediaType,
                offsetID: ""
              })}>{p.name}</Button.Root>
        </li>
        <Separator.Root class="border-b-2 border-zinc-600" />
      {/each}
    {:else}
      <p class="text-zinc-800 dark:text-zinc-200">No Playlists</p>
    {/if}
  </ul>
</section>
