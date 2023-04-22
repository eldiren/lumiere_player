<script lang="ts">
  import { getContextClient, mutationStore } from "@urql/svelte";
  import type { OperationResultStore } from "@urql/svelte/dist/types/common";
  import DefaultProfile from "../assets/img/default.png";
  import Waypoint from "svelte-waypoint";
  import Tooltip, { Wrapper } from "@smui/tooltip";
  import CircularProgress from "@smui/circular-progress";
  import TextField from "@smui/textfield";
  import IconButton from "@smui/icon-button";
  import Select, { Option } from "@smui/select";
  import Menu from "@smui/menu";
  import Button from "@smui/button";
  import Badge from "@smui-extra/badge";
  import AppMediaListItem from "./AppMediaListItem.svelte";
  import List from "@smui/list";
  import { emptyUser, type LogoutMutationData } from "../interfaces/user";
  import { logoutMutation } from "../graphql";

  import {
    currentUser,
    navNotifications,
    notificationDrawerOpen,
    database,
    searchList,
  } from "./AppStore";

  let searchMenu: Menu;
  let playlistAddMenu: Menu;
  let mediaFolderAddMenu: Menu;
  let playlistType = 2;
  let playlistName = "";
  let folderLocation = "";
  let searchInput = "";
  let searchQuery = "";
  let searchOffset = 0;
  let logoutResult: OperationResultStore<LogoutMutationData>;

  let timer: NodeJS.Timeout;

  const client = getContextClient();

  const logoutUser = () => {
    logoutResult = mutationStore<any, LogoutMutationData>({
      client,
      query: logoutMutation,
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
    database.resetStore(client)
  }

  $: database.searchMedia(client, {
    query: searchQuery,
    limit: 10,
    offset: searchOffset,
  });

  const searchMedia = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      searchQuery = searchInput;
      searchOffset = 0;
    }, 1500);
  };

  const handleAddPlaylist = () => {
    playlistAddMenu.setOpen(false);

    database.addPlaylist(client, {
      name: playlistName,
      type: playlistType,
    });

    playlistName = "";
  };

  const handleAddMediaFolder = () => {
    mediaFolderAddMenu.setOpen(false);

    database.addMediaFromFolder(client, { folder: folderLocation });

    folderLocation = "";
  };
</script>

<nav class="mainContainer">
  <div class="logoContainer">
    <div style="display: flex; gap: 5px; flex-direction: row;">
      <div style="display: flex; gap: 5px; flex-direction: row;">
        <img
          style="width: 30px; height: 30px"
          src={$currentUser.profileimg
            ? $currentUser.profileimg
            : DefaultProfile}
          alt="profile"
        />
        <p>{$currentUser.username}</p>
      </div>
      <div>
        <Wrapper>
          <IconButton
            class="material-icons"
            on:click={logoutUser}
          >
            logout
          </IconButton>
          <Tooltip>Logout</Tooltip>
        </Wrapper>
      </div>
    </div>
    <div>|</div>
    <Wrapper>
      <IconButton
        class="material-icons"
        on:click={() => playlistAddMenu.setOpen(true)}
      >
        playlist_add
      </IconButton>
      <Tooltip>Add Playlist or Collection</Tooltip>
    </Wrapper>
    <Menu bind:this={playlistAddMenu}>
      <div style="padding: 10px">
        <Select id="playlistTypeSelect" label="Type" bind:value={playlistType}>
          <Option value={2}>Playlist</Option>
          <Option value={4}>Collection</Option>
        </Select>
        <TextField name="playlistName" label="Name" bind:value={playlistName} />
        <Button
          variant="raised"
          style="margin-top: 5px"
          on:click={handleAddPlaylist}
        >
          Add
        </Button>
      </div>
    </Menu>

    <Wrapper>
      <IconButton
        class="material-icons"
        on:click={() => mediaFolderAddMenu.setOpen(true)}
      >
        perm_media
      </IconButton>
      <Tooltip>Add Media from folder</Tooltip>
    </Wrapper>
    <Menu bind:this={mediaFolderAddMenu}>
      <div style="padding: 10px">
        <TextField
          name="folderLocation"
          label="Folder"
          bind:value={folderLocation}
        />
        <Button
          variant="raised"
          style="margin-top: 5px"
          on:click={handleAddMediaFolder}
        >
          Add
        </Button>
      </div>
    </Menu>
    <Wrapper>
      <IconButton
        class="material-icons"
        on:click={() => database.resetStore(client)}
      >
        layers_clear
      </IconButton>
      <Tooltip>Clear store</Tooltip>
    </Wrapper>
  </div>
  <div class="searchContainer">
    <div class="material-icons">search</div>
    <TextField
      on:click={() => searchMenu.setOpen(true)}
      on:keyup={searchMedia}
      name="search"
      bind:value={searchInput}
      style="height:auto;"
    />
    <div>
      <IconButton style="position: relative;">
        <IconButton
          class="material-icons"
          on:click={() => notificationDrawerOpen.set(true)}>info</IconButton
        >
        {#if $navNotifications.length > 0}
          <Badge aria-label="unread notification count"
            >{$navNotifications.length}</Badge
          >
        {/if}
      </IconButton>
    </div>
  </div>
  <Menu bind:this={searchMenu} style="z-index: 2">
    <div style=" background-color: #333; height: 30vh; overflow-y: scroll; ">
      <div class="searchListContainer">
        <List twoLine avatarList>
          {#if $searchList.data && $searchList.data.length > 0}
            {#each $searchList.data as res (res._id)}
              <AppMediaListItem
                media={res}
                selected={false}
                showSelect={false}
              />
            {/each}
          {:else}
            <p>No results</p>
          {/if}
          {#if $searchList.fetching}
            <CircularProgress
              style="height: 32px; width: 32px;"
              indeterminate
            />
          {:else}
            <Waypoint
              once={false}
              on:enter={() => {
                searchOffset = $searchList.data.length || 0;
              }}
            />
          {/if}
        </List>
      </div>
    </div>
  </Menu>
</nav>

<style>
  .mainContainer {
    display: flex;
    padding: 10px;
    align-items: center;
    justify-content: space-between;
    background-color: var(--mdc-theme-primary);
  }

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

  .searchListContainer {
    width: 55vw;
    height: 45vh;
  }
</style>
