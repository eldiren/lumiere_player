<script lang="ts">
  import DefaultProfile from "../assets/img/default.png";
  import AppSelect from "./AppSelect.svelte";
  import { Tooltip, Popover, Button } from "bits-ui";
  import { FormInput, CircularProgress } from "./lumiere-ui";
  import AppMediaListItem from "./AppMediaListItem.svelte";
  import { emptyUser, type LogoutMutationData } from "../interfaces/user";
  import { logoutMutation } from "../graphql";
  import { getContextClient, mutationStore, type OperationResultStore } from "@urql/svelte";
  import { viewport } from "../utils/useViewportAction";

  import {
    currentUser,
    navNotifications,
    notificationDrawerOpen,
    database,
    searchList
  } from "./AppStore";

  let playlistType = 2;
  let playlistName = "";
  let searchInput = "";
  let searchQuery = "";
  let searchOffset = 0;
  let logoutResult: OperationResultStore<LogoutMutationData>;

  let timer: NodeJS.Timeout;

  const client = getContextClient();

  const logoutUser = () => {
    logoutResult = mutationStore<LogoutMutationData>({
      client,
      query: logoutMutation
    });
  };

  $: if (
    $logoutResult &&
    !$logoutResult.fetching &&
    $logoutResult.data &&
    $logoutResult.data.logout
  ) {
    currentUser.set(emptyUser);
    localStorage.removeItem("user");
    database.resetStore(client);
  }

  $: database.searchMedia(client, {
    query: searchQuery,
    limit: 10,
    offset: searchOffset
  });

  const searchMedia = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      searchQuery = searchInput;
      searchOffset = 0;
    }, 1500);
  };

  const handleAddPlaylist = () => {
    database.addPlaylist(client, {
      name: playlistName,
      type: playlistType
    });

    playlistName = "";
  };
</script>

<nav class="flex items-center justify-between bg-zinc-500 p-2.5">
  <div class="logoContainer">
    <div class="flex flex-row gap-1.5">
      <div class="flex flex-row items-center gap-1.5">
        <img
          class="h-8 w-8"
          src={$currentUser.profileimg ? $currentUser.profileimg : DefaultProfile}
          alt="profile"
        />
        <p class="text-zinc-800 dark:text-zinc-200">{$currentUser.username}</p>
      </div>
      <div>
        <Tooltip.Root openDelay={200} group="nav">
          <Tooltip.Trigger
            class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
          >
            <Button.Root class="flex items-center" on:click={logoutUser}>
              <i class="material-icons text-zinc-800 dark:text-zinc-200">logout</i>
            </Button.Root>
          </Tooltip.Trigger>
          <Tooltip.Content side="bottom" class="rounded bg-black/70 p-2 text-xs text-white"
            >Logout</Tooltip.Content
          >
        </Tooltip.Root>
      </div>
    </div>
    <p class="text-zinc-800 dark:text-zinc-200">|</p>
    <Popover.Root>
      <Popover.Trigger>
        <Tooltip.Root group="nav" openDelay={200}>
          <Tooltip.Trigger
            class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
          >
            <i class="material-icons text-zinc-800 dark:text-zinc-200"> playlist_add </i>
          </Tooltip.Trigger>
          <Tooltip.Content side="bottom" class="rounded bg-black/70 p-2 text-xs text-white"
            >Add Playlist or Collection</Tooltip.Content
          >
        </Tooltip.Root>
      </Popover.Trigger>
      <Popover.Content class="z-10 m-4 flex flex-col gap-2 rounded-sm bg-zinc-900 p-2.5 shadow-md">
        <AppSelect
          class="w-full"
          label="Type"
          on:change={(e) => (playlistType = Number(e.detail))}
          items={[
            { label: "Playlist", value: 2 },
            { label: "Collection", value: 4 }
          ]}
        />
        <FormInput name="playlistName" label="Name" bind:value={playlistName} />
        <Button.Root
          class="mt-1.5 w-fit rounded-sm bg-zinc-400 px-4 py-1 text-black hover:bg-zinc-400/85"
          on:click={handleAddPlaylist}>Add</Button.Root
        >
      </Popover.Content>
    </Popover.Root>
    <Tooltip.Root group="nav">
      <Tooltip.Trigger
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
      >
        <Button.Root class="flex items-center" on:click={() => database.resetStore(client)}
          ><i class="material-icons text-zinc-800 dark:text-zinc-200">
            layers_clear
          </i></Button.Root
        >
      </Tooltip.Trigger>
      <Tooltip.Content side="bottom" class="rounded bg-black/70 p-2 text-xs text-white"
        >Clear store</Tooltip.Content
      >
    </Tooltip.Root>
  </div>
  <div class="searchContainer">
    <Popover.Root>
      <Popover.Trigger
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
      >
        <i class="material-icons text-zinc-800 dark:text-zinc-200">search</i>
      </Popover.Trigger>
      <Popover.Content
        class="z-20 grid h-[30vh] w-[55vw] bg-zinc-700 shadow-md"
        style="grid-template-cols: h-fit 1fr"
      >
        <FormInput
          class="z-20 w-full bg-zinc-700 p-2"
          on:keyup={searchMedia}
          name="search"
          bind:value={searchInput}
        />
        <div class="min-h-0 w-full overflow-y-scroll">
          <ul>
            {#if $searchList.data && $searchList.data.length > 0}
              {#each $searchList.data as res (res._id)}
                <AppMediaListItem media={res} selected={false} showSelect={false} />
              {/each}
            {:else}
              <p class="p-4 text-zinc-800 dark:text-zinc-200">No results</p>
            {/if}
            {#if $searchList.fetching}
              <CircularProgress
                size={32}
                strokeWidth={4}
                color="#e4e4e7"
                bgColor="#00000000"
                indeterminate
              />
            {:else}
              <div
                class="h-2"
                use:viewport
                on:enter={() => {
                  searchOffset = $searchList.data.length || 0;
                }}
              ></div>
            {/if}
          </ul>
        </div>
      </Popover.Content>
    </Popover.Root>
    <div class="relative">
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        on:click={() => notificationDrawerOpen.set(true)}
        ><i class="material-icons text-zinc-800 dark:text-zinc-200">info</i></Button.Root
      >
      {#if $navNotifications.length > 0}
        <div
          aria-label="unread notification count"
          class="absolute -end-2 -top-2 inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-red-500 text-xs font-bold text-white dark:border-gray-900"
        >
          {$navNotifications.length}
        </div>
      {/if}
    </div>
  </div>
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
