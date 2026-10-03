<script lang="ts">
  import Nav from "$lib/components/Nav.svelte";
  import AppPlayer from "$lib/components/AppPlayer.svelte";
  import AppMediaList from "$lib/components/AppMediaList.svelte";
  import AppRecommendations from "$lib/components/AppRecommendations.svelte";
  import AppPlaylist from "$lib/components/AppPlaylist.svelte";
  import AppPreferences from "$lib/components/AppPreferences.svelte";
  import AppSearch from "$lib/components/AppSearch.svelte";
  import AppCtrls from "$lib/components/AppCtrls.svelte";
  import { Tabs } from "bits-ui";
  import MediaQuery from "$lib/components/MediaQuery.svelte";
  import AppMediaMenu from "$lib/components/AppMediaMenu.svelte";
  import AppNotification from "$lib/components/AppNotification.svelte";
  import type { GetUserInfoData, GetUserInfoVars } from "$lib/interfaces/user";
  import { getUserInfoQuery } from "$lib/client/graphql";
  import * as Sheet from "$lib/components/ui/sheet/index.js";
  import { fetchGraphQL } from "$lib/client/fetchGraphQL";
  import { isOnline } from "$lib/client/connectivity";
  import { untrack } from "svelte";
  import { writeStorage } from "$lib/client/storage";

  import {
    activeView,
    appDrawerOpen,
    currentMedia,
    currentUser,
    notificationDrawerOpen,
    player
  } from "$lib/stores/app.svelte";

  let lastID = "";

  let tabs = [
    { label: "Media", icon: "music_note" },
    { label: "Playlist", icon: "playlist_play" },
    { label: "Player", icon: "play_arrow" },
    { label: "Search", icon: "search" },
    { label: "Settings", icon: "settings" }
  ];

  let selectedTab = $state(tabs[0]);

  $effect(() => {
    // On mobile the recommendations view lives in the Media tab area, so focus
    // that tab when the user opens recommendations from the Playlist tab.
    if ($activeView === "recommendations") selectedTab = tabs[0];
  });

  // Refresh the cached user once per signed-in session, not on every write to the store.
  // A failed request re-publishes the cached user (`fetchGraphQL` does that to keep an
  // offline reload signed in), which lands back here as a change — so without this guard a
  // dropped connection turned the refresh into a request loop. Going offline clears the
  // guard so the user is refreshed again on the way back up.
  let refreshedUser = "";

  $effect(() => {
    const id = $currentUser._id;
    const online = $isOnline;

    untrack(() => {
      if (!online) {
        refreshedUser = "";
        return;
      }

      if (!id || refreshedUser === id) return;
      refreshedUser = id;

      fetchGraphQL<GetUserInfoData, GetUserInfoVars>(getUserInfoQuery, {})
        .then((res) => {
          writeStorage("user", { ...res.getUserInfo });
        })
        // Nothing to store — the cached user stays as it is.
        .catch(() => {});
    });
  });

  $effect(() => {
    const media = $currentMedia;
    if (lastID === media._id) return;

    lastID = media._id;

    const meta = (name: string) => media.metadata.find((m) => m.name === name)?.value;
    const artist = meta("artist");
    const album = meta("album");
    const artwork = meta("artwork");

    player.setSrc(meta("location"), meta("subtitle"));

    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: media.name,
        artist: artist ? artist : "",
        album: album ? album : "",
        artwork: artwork && artwork.length ? [{ src: artwork[0] }] : []
      });
    }
  });
</script>

<Sheet.Root bind:open={$appDrawerOpen}>
  <Sheet.Content side="left" class="bg-zinc-300 pt-safe dark:bg-zinc-800">
    <Sheet.Header>
      <Sheet.Title class="py-2.5 pl-5 text-xl font-bold text-zinc-800 dark:text-zinc-200"
        >Media Menu</Sheet.Title>
    </Sheet.Header>
    <AppMediaMenu />
  </Sheet.Content>
</Sheet.Root>

<Sheet.Root bind:open={$notificationDrawerOpen}>
  <Sheet.Content side="left" class="bg-zinc-300 pt-safe dark:bg-zinc-800">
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
            {#if $activeView === "recommendations"}
              <AppRecommendations class="overflow-y-scroll" />
            {:else}
              <AppMediaList class="overflow-y-scroll" />
            {/if}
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
              <Tabs.List class="flex items-center justify-around gap-4 pb-safe">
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
            {#if $activeView === "recommendations"}
              <AppRecommendations class="overflow-y-scroll" />
            {:else}
              <AppMediaList class="overflow-y-scroll" />
            {/if}
            <div><AppCtrls /></div>
          </section>
        </div>
      {/if}
    {/snippet}
  </MediaQuery>
</div>
