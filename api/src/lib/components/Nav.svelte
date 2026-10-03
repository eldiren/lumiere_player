<script lang="ts">
  import DefaultProfile from "$lib/assets/default.png";
  import { Tooltip, Popover, Button, Label } from "bits-ui";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { FormInput, CircularProgress } from "$lib/components/lumiere-ui";
  import AppSelect from "$lib/components/AppSelect.svelte";
  import AppMediaListItem from "$lib/components/AppMediaListItem.svelte";
  import SmartPlaylistDialog from "$lib/components/SmartPlaylistDialog.svelte";
  import { emptyUser, type LogoutMutationData } from "$lib/interfaces/user";
  import { MediaType, type SmartQueryRule } from "$lib/interfaces/media";
  import { logoutMutation } from "$lib/client/graphql";
  import { viewport } from "$lib/client/useViewportAction";
  import { fetchGraphQL } from "$lib/client/fetchGraphQL";

  import { checkConnection, isOnline } from "$lib/client/connectivity";
  import { removeStorage } from "$lib/client/storage";
  import { goto } from "$app/navigation";

  import {
    currentUser,
    failedMutations,
    MediaListStore,
    navNotifications,
    notificationDrawerOpen,
    openFailedChanges,
    openPreferences,
    pendingMutations,
    syncingMutations
  } from "$lib/stores/app.svelte";

  // The select works in strings; the mutation wants the numeric MediaType.
  let playlistType = $state(MediaType.Playlist.toString());
  let playlistName = $state("");
  let isSmart = $state(false);
  let smartDialogOpen = $state(false);
  let smartRules: SmartQueryRule[] = $state([]);
  let searchInput = $state("");
  let searchQuery = $state("");
  let searchOffset = $state(0);
  let searchContainer: HTMLDivElement | null = $state(null);
  let savedSearchScroll = $state(0);
  let timer: ReturnType<typeof setTimeout>;
  const database = new MediaListStore();

  const logoutUser = () => {
    fetchGraphQL<LogoutMutationData, {}>(logoutMutation).then(() => {
      currentUser.set(emptyUser);
      removeStorage("user");
      MediaListStore.resetStore();
      goto("/login", { replaceState: true });
    });
  };

  $effect(() => {
    if (searchQuery)
      database.searchMedia({
        query: searchQuery,
        limit: 10,
        offset: searchOffset
      });
  });

  $effect(() => {
    if (searchContainer) searchContainer.scrollTop = savedSearchScroll;
  });

  const searchMedia = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      searchQuery = searchInput;
      searchOffset = 0;
    }, 1500);
  };

  const handleAddPlaylist = () => {
    MediaListStore.addPlaylist({
      name: playlistName,
      type: Number(playlistType),
      smart: isSmart,
      smartQuery: isSmart ? smartRules : undefined
    });

    playlistName = "";
    isSmart = false;
    smartRules = [];
  };
</script>

<nav class="bg-zinc-500 pt-safe">
  <section class="flex items-center justify-between p-2.5">
    <div class="logoContainer">
      <div class="flex flex-row gap-1.5">
        <div class="flex flex-row items-center gap-1.5">
          <img
            class="h-8 w-8"
            src={$currentUser.profileimg ? $currentUser.profileimg : DefaultProfile}
            alt="profile" />
          <p class="text-zinc-800 dark:text-zinc-200">{$currentUser.username}</p>
        </div>
        <div>
          <Tooltip.Root>
            <Tooltip.Trigger
              class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
              onclick={logoutUser}>
              <i class="material-icons text-zinc-800 dark:text-zinc-200">logout</i>
            </Tooltip.Trigger>
            <Tooltip.Content side="bottom" class="rounded bg-black/70 p-2 text-xs text-white"
              >Logout</Tooltip.Content>
          </Tooltip.Root>
        </div>
        <!-- Only shown when there is something to say: the connection is down, edits made
             offline are still waiting, or some were rejected outright. Clicking opens the
             failed-changes view when there is one to open, otherwise it retries the
             connection immediately instead of waiting out the reconnect backoff. -->
        {#if !$isOnline || $pendingMutations || $failedMutations.length}
          <div class="flex items-center">
            <Tooltip.Root>
              <Tooltip.Trigger
                class="relative flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
                onclick={() =>
                  $failedMutations.length ? openFailedChanges.set(true) : checkConnection()}>
                <i
                  class="material-icons {$failedMutations.length
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-zinc-800 dark:text-zinc-200'}">
                  {#if $failedMutations.length}sync_problem{:else if !$isOnline}cloud_off{:else if $syncingMutations}sync{:else}cloud_queue{/if}
                </i>
                {#if $pendingMutations || $failedMutations.length}
                  <span
                    class="absolute -top-0.5 -right-0.5 rounded-full bg-red-600 px-1 text-[10px] leading-4 text-white">
                    {$pendingMutations + $failedMutations.length}
                  </span>
                {/if}
              </Tooltip.Trigger>
              <Tooltip.Content side="bottom" class="rounded bg-black/70 p-2 text-xs text-white">
                {#if $failedMutations.length}
                  {$failedMutations.length} change{$failedMutations.length === 1 ? "" : "s"} couldn't
                  be saved — click to review
                {:else if $syncingMutations}
                  Syncing offline changes…
                {:else if !$isOnline}
                  Offline — {$pendingMutations} change{$pendingMutations === 1 ? "" : "s"} waiting
                {:else}
                  {$pendingMutations} change{$pendingMutations === 1 ? "" : "s"} waiting to sync
                {/if}
              </Tooltip.Content>
            </Tooltip.Root>
          </div>
        {/if}
      </div>
      <p class="text-zinc-800 dark:text-zinc-200">|</p>
      <Popover.Root>
        <Popover.Trigger>
          <Tooltip.Root>
            <Tooltip.Trigger
              class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400">
              <i class="material-icons text-zinc-800 dark:text-zinc-200"> playlist_add </i>
            </Tooltip.Trigger>
            <Tooltip.Content side="bottom" class="rounded bg-black/70 p-2 text-xs text-white"
              >Add Playlist or Collection</Tooltip.Content>
          </Tooltip.Root>
        </Popover.Trigger>
        <Popover.Content
          class="z-10 m-4 flex flex-col gap-2 rounded-sm bg-zinc-900 p-2.5 shadow-md">
          <AppSelect
            class="w-full"
            id="playlistTypeSelect"
            label="Type"
            bind:value={playlistType}
            items={[
              { label: "Playlist", value: MediaType.Playlist.toString() },
              { label: "Collection", value: MediaType.Collection.toString() }
            ]} />
          <FormInput name="playlistName" label="Name" bind:value={playlistName} />
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <Checkbox id="playlistSmart" bind:checked={isSmart} />
              <Label.Root class="text-zinc-200" for="playlistSmart">Smart</Label.Root>
            </div>
            {#if isSmart}
              <Button.Root
                class="flex items-center gap-1 rounded-sm px-2 py-1 text-zinc-200 hover:bg-zinc-700"
                onclick={() => (smartDialogOpen = true)}>
                <i class="material-icons text-base">settings</i>
                <span class="text-sm">{smartRules.length ? "Edit rules" : "Add rules"}</span>
              </Button.Root>
            {/if}
          </div>
          <Button.Root
            class="mt-1.5 w-fit rounded-sm bg-zinc-400 px-4 py-1 text-black hover:bg-zinc-400/85"
            onclick={handleAddPlaylist}>Add</Button.Root>
        </Popover.Content>
      </Popover.Root>
      {#if smartDialogOpen}
        <SmartPlaylistDialog
          bind:open={smartDialogOpen}
          title="New Smart Playlist"
          initialRules={smartRules}
          onSave={(rules) => (smartRules = rules)} />
      {/if}
      <Tooltip.Root>
        <Tooltip.Trigger
          class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
          onclick={() => MediaListStore.resetStore()}>
          <i class="material-icons text-zinc-800 dark:text-zinc-200"> layers_clear </i>
        </Tooltip.Trigger>
        <Tooltip.Content side="bottom" class="rounded bg-black/70 p-2 text-xs text-white"
          >Clear store</Tooltip.Content>
      </Tooltip.Root>
    </div>
    <div class="searchContainer">
      <Popover.Root>
        <Popover.Trigger
          class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400">
          <i class="material-icons text-zinc-800 dark:text-zinc-200">search</i>
        </Popover.Trigger>
        <Popover.Content
          class="z-20 grid h-[30vh] w-[55vw] bg-zinc-700 shadow-md"
          style="grid-template-cols: h-fit 1fr"
          onCloseAutoFocus={() => (savedSearchScroll = searchContainer?.scrollTop || 0)}>
          <FormInput
            class="z-20 w-full bg-zinc-700 p-2"
            onkeyup={searchMedia}
            name="search"
            bind:value={searchInput} />
          <div bind:this={searchContainer} class="min-h-0 w-full overflow-y-scroll">
            <ul>
              {#if database.data && database.data.length > 0}
                {#each database.data as res (res._id)}
                  <AppMediaListItem media={res} selected={false} showSelect={false} />
                {/each}
              {:else}
                <p class="p-4 text-zinc-800 dark:text-zinc-200">No results</p>
              {/if}
              {#if database.fetching}
                <CircularProgress
                  size={32}
                  strokeWidth={4}
                  color="#e4e4e7"
                  bgColor="#00000000"
                  indeterminate />
              {:else}
                <div
                  class="h-2"
                  use:viewport
                  onenter={() => {
                    searchOffset = database.data.length || 0;
                  }}>
                </div>
              {/if}
            </ul>
          </div>
        </Popover.Content>
      </Popover.Root>
      <Tooltip.Root>
        <Tooltip.Trigger
          class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
          onclick={() => openPreferences.set(true)}>
          <i class="material-icons text-zinc-800 dark:text-zinc-200">settings</i>
        </Tooltip.Trigger>
        <Tooltip.Content side="bottom" class="rounded bg-black/70 p-2 text-xs text-white"
          >Preferences</Tooltip.Content>
      </Tooltip.Root>
      <div class="relative">
        <Button.Root
          class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
          onclick={() => notificationDrawerOpen.set(true)}
          ><i class="material-icons text-zinc-800 dark:text-zinc-200">info</i></Button.Root>
        {#if $navNotifications.length > 0}
          <div
            aria-label="unread notification count"
            class="absolute -end-2 -top-2 inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-red-500 text-xs font-bold text-white dark:border-gray-900">
            {$navNotifications.length}
          </div>
        {/if}
      </div>
    </div>
  </section>
</nav>

<style>
  .logoContainer {
    display: flex;
    flex-direction: row;
    align-items: center;
  }

  .searchContainer {
    display: flex;
    align-self: flex-end;
    align-items: center;
    justify-content: flex-end;
  }
</style>
