<script lang="ts">
  import Nav from "./Nav.svelte";
  import AppPlayer from "./AppPlayer.svelte";
  import AppMediaList from "./AppMediaList.svelte";
  import AppPlaylist from "./AppPlaylist.svelte";
  import AppCtrls from "./AppCtrls.svelte";
  import { Tabs } from "bits-ui";
  import MediaQuery from "./MediaQuery.svelte";
  import AppMediaMenu from "./AppMediaMenu.svelte";
  import AppNotification from "./AppNotification.svelte";
  import type { GetUserInfoData, GetUserInfoVars } from "../interfaces/user";
  import { getUserInfoQuery } from "../graphql";
  import * as Sheet from "$lib/components/ui/sheet/index.js";
  import { fetchGraphQL } from "../utils/fetchGraphQL";

  import {
    appDrawerOpen,
    currentMedia,
    currentUser,
    database,
    notificationDrawerOpen,
    openPreferences
  } from "./AppStore.svelte";

  let tabs = [
    { label: "Media", icon: "music_note" },
    { label: "Playlist", icon: "playlist_play" },
    { label: "Player", icon: "play_arrow" }
  ];

  const navHeight = 60;

  let selectedTab = $state(tabs[0]);

  $effect(() => {
    if ($currentUser._id) {
      fetchGraphQL<GetUserInfoData, GetUserInfoVars>(getUserInfoQuery, {}).then((res) => {
        localStorage.setItem("user", JSON.stringify({ ...res.getUserInfo }));
      });
    }
  });

  if (typeof window.api !== "undefined") {
    const { onOpenFile } = window.api;

    onOpenFile((data) => {
      database.addLocalMedia(data);
      currentMedia.set(data);
    });
  }
</script>

<Sheet.Root bind:open={$appDrawerOpen}>
  <Sheet.Content side="left" class="bg-zinc-300 dark:bg-zinc-800">
    <Sheet.Header>
      <Sheet.Title class="py-2.5 pl-5 text-xl font-bold text-zinc-800 dark:text-zinc-200"
        >Media Menu</Sheet.Title
      >
    </Sheet.Header>
    <AppMediaMenu />
  </Sheet.Content>
</Sheet.Root>

<Sheet.Root bind:open={$notificationDrawerOpen}>
  <Sheet.Content side="left" class="bg-zinc-300 dark:bg-zinc-800">
    <Sheet.Header>
      <Sheet.Title class="py-2.5 pl-5 text-xl font-bold text-zinc-800 dark:text-zinc-200"
        >Notifications</Sheet.Title
      >
    </Sheet.Header>
    <AppNotification />
  </Sheet.Content>
</Sheet.Root>

<div class="grid h-dvh" style="grid-template-rows: repeat(2, auto);">
  <div style="height: {navHeight}px;">
    <Nav />
  </div>
  <MediaQuery query="(max-width: 600px)">
    {#snippet children({ matches })}
      {#if matches}
        <div
          id="mobileMain"
          class="grid h-full overflow-hidden"
          style="grid-auto-rows: calc(100vh - var(--nav-height) px - 72px) 72px; --nav-height: {navHeight}px"
        >
          <div
            style={`display: ${selectedTab.label === "Media" ? "grid" : "none"}`}
            class="mobileMedia"
          >
            <div class="mobileMediaList">
              <AppMediaList />
            </div>
            <div><AppCtrls /></div>
          </div>
          <div
            style={`display: ${selectedTab.label === "Playlist" ? "block" : "none"}`}
            class="mobilePlaylist"
          >
            <AppPlaylist />
          </div>
          <div
            style={`display: ${selectedTab.label === "Player" ? "block" : "none"}`}
            class="mobilePlayer"
          >
            <AppPlayer />
          </div>
          <div>
            <Tabs.Root bind:value={selectedTab.label}>
              <Tabs.List class="flex items-center justify-around gap-4">
                {#each tabs as tab}
                  <Tabs.Trigger
                    class="w-full p-2 data-[state=active]:text-zinc-800 dark:text-zinc-500 data-[state=active]:dark:text-zinc-200"
                    value={tab.label}
                  >
                    <i class="material-icons">{tab.icon}</i>
                    <p>{tab.label}</p>
                  </Tabs.Trigger>
                {/each}
              </Tabs.List>
            </Tabs.Root>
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
    {/snippet}
  </MediaQuery>
</div>

<style>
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
