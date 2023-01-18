<script lang="ts">
  import { queryStore, mutationStore, getContextClient } from "@urql/svelte";
  import type { OperationResultStore } from "@urql/svelte/dist/types/common";
  import { MediaType } from "../interfaces/media";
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

  import {
    currentUser,
    playlist,
    navNotifications,
    getCollections,
    getMedia,
    notificationDrawerOpen,
    currentMedia,
  } from "./AppStore";

  import List, {
    Item,
    Separator,
    Text,
    PrimaryText,
    SecondaryText,
    Graphic,
  } from "@smui/list";

  import {
    addMediaFromFolderMutation,
    addPlaylistMutation,
    getSearchResultsQuery,
  } from "../graphql";

  import type {
    AddMediaFromFolderMutationData,
    AddMediaFromFolderMutationVars,
    AddPlaylistMutationData,
    AddPlaylistMutationVars,
    GetSearchResultsQueryData,
    GetSearchResultsQueryVars,
  } from "../interfaces/media";

  let searchMenu: Menu;
  let playlistAddMenu: Menu;
  let mediaFolderAddMenu: Menu;
  let playlistType = 2;
  let playlistName = "";
  let folderLocation = "";
  let searchInput = "";
  let searchQuery = "";
  let searchOffset = 0;
  let searchResult: OperationResultStore<
    GetSearchResultsQueryData,
    GetSearchResultsQueryVars
  >;
  let addPlaylistResult: OperationResultStore<
    AddPlaylistMutationData,
    AddPlaylistMutationVars
  >;
  let addMediaFromFolderResult: OperationResultStore<
    AddMediaFromFolderMutationData,
    AddMediaFromFolderMutationVars
  >;
  let timer: NodeJS.Timeout;

  const client = getContextClient();

  $: searchResult = queryStore<
    GetSearchResultsQueryData,
    GetSearchResultsQueryVars
  >({
    client,
    query: getSearchResultsQuery,
    variables: {
      query: searchQuery,
      limit: 10,
      offset: searchOffset,
    },
  });

  const genSearchLine = (res) => {
    let artist = res.metadata.find((e: any) => e.name === "artist")?.value;
    artist = artist ? artist + " - " : "";
    return `${artist}${
      {
        [MediaType.AudioTrack]: "Track",
        [MediaType.VideoTrack]: "Video",
        [MediaType.Playlist]: "Playlist",
        [MediaType.Album]: "Album",
        [MediaType.Collection]: "Collection",
      }[res.mediaType]
    }`;
  };

  const searchMedia = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      searchQuery = searchInput;
    }, 1500);
  };

  $: if ($addPlaylistResult && $addPlaylistResult.data) {
    getCollections(client);
  }

  const handleAddPlaylist = () => {
    playlistAddMenu.setOpen(false);

    addPlaylistResult = mutationStore<
      any,
      AddPlaylistMutationData,
      AddPlaylistMutationVars
    >({
      client,
      query: addPlaylistMutation,
      variables: {
        name: playlistName,
        type: playlistType,
      },
    });

    playlistName = "";
  };

  const handleAddMediaFolder = () => {
    mediaFolderAddMenu.setOpen(false);

    addMediaFromFolderResult = mutationStore<
      any,
      AddMediaFromFolderMutationData,
      AddMediaFromFolderMutationVars
    >({
      client,
      query: addMediaFromFolderMutation,
      variables: { folder: folderLocation },
    });

    folderLocation = "";
  };
</script>

<nav class="mainContainer">
  <div class="logoContainer">
    <div style="display: flex; gap: 5px; flex-direction: row;">
      <img
        style="width: 30px; height: 30px"
        src={$currentUser.profileimg ? $currentUser.profileimg : DefaultProfile}
        alt="profile"
      />
      <p>{$currentUser.username}</p>
    </div>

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
          {#if $searchResult && !$searchResult.fetching && $searchResult.data && $searchResult.data.search.length > 0}
            {#each $searchResult.data.search as res (res._id)}
              <Item
                on:click={() => {
                  switch (res.mediaType) {
                    case MediaType.AudioTrack:
                    case MediaType.VideoTrack:
                      getMedia(client, res._id);
                      break;
                    case MediaType.Playlist:
                    case MediaType.Album:
                    case MediaType.Collection:
                      playlist.set({
                        id: res._id,
                        name: res.name,
                        mediaType: res.mediaType,
                        offsetID: "",
                        reset: false,
                      });
                      break;
                  }
                  searchMenu.setOpen(false);
                }}
              >
                <Graphic>
                  <div class="material-icons">help</div>
                </Graphic>
                <Text>
                  <PrimaryText>{res.name}</PrimaryText>
                  <SecondaryText>{genSearchLine(res)}</SecondaryText>
                </Text>
              </Item>
              <Separator />
            {/each}
          {:else}
            <p>No results</p>
          {/if}
          {#if $searchResult && ($searchResult.fetching || $searchResult.stale)}
            <CircularProgress
              style="height: 32px; width: 32px;"
              indeterminate
            />
          {:else}
            <Waypoint
              once={false}
              on:enter={() => {
                searchOffset = $searchResult.data?.search.length || 0;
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
    background-color: var(--mdc-theme--primary-bg);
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
