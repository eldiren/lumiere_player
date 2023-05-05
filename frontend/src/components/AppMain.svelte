<script lang="ts">
  import Nav from "./Nav.svelte";
  import AppPlayer from "./AppPlayer.svelte";
  import AppMediaList from "./AppMediaList.svelte";
  import AppPlaylist from "./AppPlaylist.svelte";
  import AppCtrls from "./AppCtrls.svelte";
  import Tab, { Label, Icon } from "@smui/tab";
  import TabBar from "@smui/tab-bar";
  import MediaQuery from "./MediaQuery.svelte";
  import AppMediaMenu from "./AppMediaMenu.svelte";
  import AppNotification from "./AppNotification.svelte";
  import type { GetUserInfoData, GetUserInfoVars } from "../interfaces/user";
  import { getUserInfoQuery } from "../graphql";

  import {
    getContextClient,
    queryStore,
    type OperationResultStore,
  } from "@urql/svelte";

  import {
    appDrawerOpen,
    currentMedia,
    currentUser,
    database,
    notificationDrawerOpen,
    openPreferences,
  } from "./AppStore";

  import Drawer, {
    Scrim,
    AppContent,
    Content,
    Header,
    Title,
  } from "@smui/drawer";

  let tabs = [
    { label: "Media", icon: "music_note" },
    { label: "Playlist", icon: "playlist_play" },
    { label: "Player", icon: "play_arrow" },
  ];

  let selectedTab = tabs[0];
  const navHeight = 60;
  const client = getContextClient();

  let getUserInfoResult: OperationResultStore<GetUserInfoData, GetUserInfoVars>;

  $: if ($currentUser._id) {
    getUserInfoResult = queryStore<GetUserInfoData, GetUserInfoVars>({
      client,
      query: getUserInfoQuery,
      variables: {},
    });
  }

  $: if (
    $getUserInfoResult &&
    !$getUserInfoResult.fetching &&
    $getUserInfoResult.data
  ) {
    currentUser.set($getUserInfoResult.data.getUserInfo);
    localStorage.setItem(
      "user",
      JSON.stringify({ ...$getUserInfoResult.data.getUserInfo })
    );
  }

  if (typeof window.api !== "undefined") {
    const { onOpenFile, onPreferences } = window.api;

    onOpenFile((data) => {
      database.addLocalMedia(data);
      currentMedia.set(data);
    });

    onPreferences(() => openPreferences.set(true));
  }
</script>

<Drawer fixed={false} variant="modal" bind:open={$appDrawerOpen}>
  <Header>
    <Title>Media Menu</Title>
  </Header>
  <Content><AppMediaMenu /></Content>
</Drawer>
<Scrim fixed={false} />

<Drawer fixed={false} variant="modal" bind:open={$notificationDrawerOpen}>
  <Header>
    <Title>Notifications</Title>
  </Header>
  <Content><AppNotification /></Content>
</Drawer>
<Scrim fixed={false} on:click={() => notificationDrawerOpen.set(false)} />

<AppContent>
  <div class="main">
    <div style="height: {navHeight}px;">
      <Nav />
    </div>
    <MediaQuery query="(max-width: 600px)" let:matches>
      {#if matches}
        <div class="mobileMain" style="--nav-height: {navHeight}px">
          <div
            style={`display: ${
              selectedTab.label === "Media" ? "grid" : "none"
            }`}
            class="mobileMedia"
          >
            <div class="mobileMediaList">
              <AppMediaList />
            </div>
            <div><AppCtrls /></div>
          </div>
          <div
            style={`display: ${
              selectedTab.label === "Playlist" ? "block" : "none"
            }`}
            class="mobilePlaylist"
          >
            <AppPlaylist />
          </div>
          <div
            style={`display: ${
              selectedTab.label === "Player" ? "block" : "none"
            }`}
            class="mobilePlayer"
          >
            <AppPlayer />
          </div>
          <div>
            <TabBar {tabs} let:tab bind:active={selectedTab}>
              <Tab {tab}>
                <Label>{tab.label}</Label>
                <Icon class="material-icons">{tab.icon}</Icon>
              </Tab>
            </TabBar>
          </div>
        </div>
      {:else}
        <div class="webMain">
          <section style="--nav-height: {navHeight}px" class="leftSection">
            <div class="webPlaylist">
              <AppPlaylist />
            </div>
            <AppPlayer />
          </section>
          <section style="--nav-height: {navHeight}px" class="rightSection">
            <div class="webMedia">
              <AppMediaList />
            </div>
            <div><AppCtrls /></div>
          </section>
        </div>
      {/if}
    </MediaQuery>
  </div>
</AppContent>

<style>
  .main {
    display: grid;
    height: 100vh;
    grid-template-rows: repeat(2, auto);
    overflow: hidden;
  }

  .mobileMain {
    display: grid;
    height: 100%;
    overflow: hidden;
    grid-auto-rows: calc(100vh - var(--nav-height) px - 72px) 72px;
  }

  .mobileMediaList {
    overflow-y: scroll;
  }

  .mobilePlaylist {
    overflow-y: scroll;
  }

  .mobileMedia {
    overflow: hidden;
  }

  .mobilePlayer {
    overflow: hidden;
  }

  .webMain {
    display: grid;
    height: 100%;
    grid-template-columns: 1fr 3fr;
  }

  .leftSection {
    display: grid;
    height: calc(100vh - var(--nav-height));
  }

  .webPlaylist {
    overflow-y: scroll;
  }

  .webMedia {
    overflow-y: scroll;
  }

  .rightSection {
    display: grid;
    height: calc(100vh - var(--nav-height));
  }
</style>
