<script lang="ts">
  import Nav from "./Nav.svelte";
  import AppPlayer from "./AppPlayer.svelte";
  import AppMediaList from "./AppMediaList.svelte";
  import AppRecommendations from "./AppRecommendations.svelte";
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
  import { toLocalFileUrl } from "../utils/localFile";
  import { isOnline } from "../utils/connectivity";
  import { get } from "svelte/store";
  import { untrack } from "svelte";

  import {
    activeView,
    apiUrl,
    appDrawerOpen,
    currentMedia,
    currentUser,
    mediaDir,
    MediaListStore,
    notificationDrawerOpen,
    openPreferences,
    player,
    remoteAddress,
    storageUrl,
    toggleNextMedia,
    togglePrevMedia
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
          localStorage.setItem("user", JSON.stringify({ ...res.getUserInfo }));
        })
        // Nothing to store — the cached user stays as it is.
        .catch(() => {});
    });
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
      if (data.remoteAddress) remoteAddress.set(data.remoteAddress);

      openPreferences.set(true);
    });

    window.api.onScreenshot(() => {
      const video = $player.video;
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/png");
        const base64Data = dataUrl.replace(/^data:image\/png;base64,/, "");
        window.api.invokeSaveScreenshot(base64Data);
      }
    });

    // Remote play: act on commands sent by a mobile device over the LAN.
    window.api.onRemoteCommand((command) => {
      switch (command.type) {
        case "playMedia":
          // Loading the media swaps the player source; flip to playing so the
          // freshly loaded track auto-plays via the video's onloadeddata.
          MediaListStore.getMedia(command.mediaID, true);
          if (!get(player).isPlaying) player.play();
          break;
        case "playPause":
          player.play();
          break;
        case "next":
          toggleNextMedia.set(true);
          break;
        case "prev":
          togglePrevMedia.set(true);
          break;
        case "seek":
          player.seek(command.time);
          break;
        case "setVolume":
          player.setVolume(command.value);
          break;
        case "getStatus":
          pushRemoteStatus();
          break;
      }
    });
  }

  // Mirror the current playback state to any connected remotes.
  const pushRemoteStatus = () => {
    if (typeof window.api === "undefined") return;

    const m = get(currentMedia);
    const p = get(player);
    const meta = (name: string) => m.metadata?.find((e: any) => e.name === name)?.value;
    const artwork = meta("artwork");

    window.api.sendRemoteStatus({
      type: "status",
      media: m._id
        ? {
            _id: m._id,
            name: m.name,
            artist: meta("artist") || "",
            album: meta("album") || "",
            artwork: (Array.isArray(artwork) ? artwork[0] : artwork) || m.artwork?.[0] || ""
          }
        : null,
      isPlaying: p.isPlaying,
      currentTime: p.currentTime,
      duration: p.duration,
      volume: p.volume
    });
  };

  $effect(() => {
    // Re-run whenever playback state changes so the remote stays in sync.
    void $currentMedia;
    void $player;
    pushRemoteStatus();
  });

  $effect(() => {
    let mediaUri = "";

    if (lastID !== $currentMedia._id) {
      (async () => {
        // Checks the disk rather than trusting the stored flag, and corrects the flag
        // when the two disagree — so an already-downloaded file plays locally even if
        // it was never marked, and a vanished one falls back to the remote URL.
        const mData = await MediaListStore.resolveLocalMedia($currentMedia._id);
        if (mData) {
          // Play the downloaded copy from disk via the custom lofile protocol.
          mediaUri = toLocalFileUrl(mData);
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
