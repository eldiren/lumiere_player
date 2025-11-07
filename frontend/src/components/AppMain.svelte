<script lang="ts">
  import Nav from "./Nav.svelte";
  import AppPlayer from "./AppPlayer.svelte";
  import AppMediaList from "./AppMediaList.svelte";
  import AppPlaylist from "./AppPlaylist.svelte";
  import AppPreferences from "./AppPreferences.svelte";
  import AppSearch from "./AppSearch.svelte";
  import AppCtrls from "./AppCtrls.svelte";
  import { Tabs } from "bits-ui";
  import MediaQuery from "./MediaQuery.svelte";
  import AppMediaMenu from "./AppMediaMenu.svelte";
  import AppNotification from "./AppNotification.svelte";
  import type { GetUserInfoData, GetUserInfoVars } from "../interfaces/user";
  import { getUserInfoQuery } from "../graphql";
  import * as Sheet from "$lib/components/ui/sheet/index.js";
  import { fetchGraphQL } from "../utils/fetchGraphQL";
  import { Capacitor } from "@capacitor/core";
  import { Filesystem, Directory } from "@capacitor/filesystem";

  import {
    apiUrl,
    appDrawerOpen,
    currentMedia,
    currentUser,
    mediaDir,
    MediaListStore,
    notificationDrawerOpen,
    openPreferences,
    player,
    storageUrl
  } from "./AppStore.svelte";

  let lastID = $state("");

  let tabs = [
    { label: "Media", icon: "music_note" },
    { label: "Playlist", icon: "playlist_play" },
    { label: "Player", icon: "play_arrow" },
    { label: "Search", icon: "search" },
    { label: "Settings", icon: "settings" }
  ];

  let selectedTab = $state(tabs[0]);

  $effect(() => {
    if ($currentUser._id) {
      fetchGraphQL<GetUserInfoData, GetUserInfoVars>(getUserInfoQuery, {}).then((res) => {
        localStorage.setItem("user", JSON.stringify({ ...res.getUserInfo }));
      });
    }
  });

  if (typeof window.api !== "undefined") {
    const { onOpenFile, onPreferences } = window.api;

    onOpenFile((data) => {
      MediaListStore.addLocalMedia(data);
      currentMedia.set(data);
    });
    window.api.onPreferences((data) => {
      mediaDir.set(data.mediaDir);
      apiUrl.set(data.apiUrl);
      storageUrl.set(data.storageUrl);

      openPreferences.set(true);
    });
  }

  $effect(() => {
    let mediaUri = "";

    if (lastID !== $currentMedia._id) {
      (async () => {
        const mData = MediaListStore.getLocalFilename($currentMedia._id);
        if (mData) {
          if (Capacitor.getPlatform() === "web") {
            if ($player.video.src) URL.revokeObjectURL($player.video.src);

            const lFile = await Filesystem.readFile({
              path: mData,
              directory: Directory.Documents
            });

            mediaUri = URL.createObjectURL(lFile.data as unknown as Blob);
          } else {
            try {
              const lUri = await Filesystem.getUri({
                path: mData,
                directory: Directory.Documents
              });

              mediaUri = Capacitor.convertFileSrc(lUri.uri);
            } catch (err) {
              console.log(err);
            }
          }
        } else {
          mediaUri = $currentMedia.metadata.find((e: any) => e.name === "location")?.value;
        }
      })().then(() => {
        lastID = $currentMedia._id;

        const artist = $currentMedia.metadata.find((m) => m.name === "artist")?.value;
        const album = $currentMedia.metadata.find((m) => m.name === "album")?.value;
        const artwork = $currentMedia.metadata.find((m) => m.name === "artwork")?.value;
        const subtitleUri = $currentMedia.metadata.find((e: any) => e.name === "subtitle")?.value;

        player.setSrc(mediaUri, subtitleUri);

        window.navigator.mediaSession.metadata = new MediaMetadata({
          title: $currentMedia.name,
          artist: artist ? artist : "",
          album: album ? album : ""
        });

        if (artwork && artwork.length)
          window.navigator.mediaSession.metadata["artwork"] = [{ src: artwork[0] }];
      });
    }
  });
</script>

<Sheet.Root bind:open={$appDrawerOpen}>
  <Sheet.Content side="left" class="pt-safe bg-zinc-300 dark:bg-zinc-800">
    <Sheet.Header>
      <Sheet.Title class="py-2.5 pl-5 text-xl font-bold text-zinc-800 dark:text-zinc-200"
        >Media Menu</Sheet.Title>
    </Sheet.Header>
    <AppMediaMenu />
  </Sheet.Content>
</Sheet.Root>

<Sheet.Root bind:open={$notificationDrawerOpen}>
  <Sheet.Content side="left" class="pt-safe bg-zinc-300 dark:bg-zinc-800">
    <Sheet.Header>
      <Sheet.Title class="py-2.5 pl-5 text-xl font-bold text-zinc-800 dark:text-zinc-200"
        >Notifications</Sheet.Title>
    </Sheet.Header>
    <AppNotification />
  </Sheet.Content>
</Sheet.Root>

<div class="grid h-dvh" style="grid-template-rows: auto 1fr;">
  <Nav />
  <MediaQuery query="(max-width: 600px)">
    {#snippet children({ matches })}
      {#if matches}
        <div id="mobileMain" class="grid h-full overflow-hidden" style="grid-auto-rows: 1fr auto;">
          <div
            style={`display: ${selectedTab.label === "Media" ? "grid" : "none"}`}
            id="mobileMedia"
            class="flex-1 overflow-hidden">
            <AppMediaList class="overflow-y-scroll" />
            <AppCtrls />
          </div>
          <div
            style={`display: ${selectedTab.label === "Playlist" ? "block" : "none"}`}
            id="mobilePlaylist"
            class="overflow-y-scroll">
            <AppPlaylist />
          </div>
          <div
            style={`display: ${selectedTab.label === "Player" ? "block" : "none"}`}
            id="mobilePlayer"
            class="overflow-hidden">
            <AppPlayer />
          </div>
          <div
            style={`display: ${selectedTab.label === "Search" ? "block" : "none"}`}
            id="mobileSearch"
            class="overflow-y-scroll">
            <AppSearch />
          </div>
          <div style={`display: ${selectedTab.label === "Settings" ? "block" : "none"}`}>
            <AppPreferences />
          </div>
          <div class="self-end">
            <Tabs.Root bind:value={selectedTab.label}>
              <Tabs.List class="pb-safe flex items-center justify-around gap-4">
                {#each tabs as tab}
                  <Tabs.Trigger
                    class="w-full p-2 data-[state=active]:text-zinc-800 dark:text-zinc-500 data-[state=active]:dark:text-zinc-200"
                    value={tab.label}>
                    <i class="material-icons">{tab.icon}</i>
                    <p>{tab.label}</p>
                  </Tabs.Trigger>
                {/each}
              </Tabs.List>
            </Tabs.Root>
          </div>
        </div>
      {:else}
        <div
          id="webMain"
          class="grid h-full overflow-hidden"
          style="grid-template-columns: 1fr 3fr;">
          <section id="leftSection" class="flex h-full flex-1 flex-col overflow-hidden">
            <AppPlaylist class="flex-1 overflow-y-scroll" />
            <AppPlayer />
          </section>
          <section
            id="rightSection"
            class="grid h-full overflow-hidden"
            style="grid-template-rows: 1fr auto;">
            <AppMediaList class="overflow-y-scroll" />
            <div><AppCtrls /></div>
          </section>
        </div>
      {/if}
    {/snippet}
  </MediaQuery>
</div>
