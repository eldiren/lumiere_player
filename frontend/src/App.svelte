<script lang="ts">
  import "./assets/css/app.css";
  import "material-icons/iconfont/material-icons.css";
  import AppLogin from "./components/AppLogin.svelte";
  import AppMain from "./components/AppMain.svelte";
  import AppSignUp from "./components/AppSignUp.svelte";
  import { CircularProgress } from "./components/lumiere-ui";
  import AppMediaEditDialog from "./components/AppMediaEditDialog.svelte";
  import AppPreferencesDialog from "./components/AppPreferencesDialog.svelte";
  import AppSyncDbDialog from "./components/AppSyncDBDialog.svelte";
  import AppYoutubeDialog from "./components/AppYoutubeDialog.svelte";
  import AppFailedChangesDialog from "./components/AppFailedChangesDialog.svelte";
  import { onDestroy, onMount } from "svelte";
  import { emptyUser } from "./interfaces/user";
  import AppNotificationProvider from "./components/AppNotificationProvider.svelte";
  import { Tooltip } from "bits-ui";
  import { overrideItemIdKeyNameBeforeInitialisingDndZones } from "svelte-dnd-action";
  import { on } from "./utils/eventBus.js";
  import { onReconnect } from "./utils/connectivity";
  import { IDLibrary, MediaType } from "./interfaces/media";
  import { Toaster } from "svelte-french-toast";

  import {
    collectionStack,
    currentUser,
    dbInitialized,
    fetchingUser,
    MediaListStore,
    signup
  } from "./components/AppStore.svelte";

  onMount(() => {
    const user = JSON.parse(localStorage.getItem("user") as any);
    user ? currentUser.set(user) : currentUser.set(emptyUser);
    fetchingUser.set(false);

    overrideItemIdKeyNameBeforeInitialisingDndZones("_id");
  });

  $effect(() => {
    if ($dbInitialized) {
      collectionStack.reset({
        id: IDLibrary,
        name: "Library",
        mediaType: MediaType.Playlist,
        offsetID: ""
      });

      MediaListStore.refreshPendingCount();
    }
  });

  // Flush anything the last session queued. Keyed on the signed-in user as well as the
  // local mirror, because a queue held back by an expired session has to go out as soon as
  // the user signs in again.
  $effect(() => {
    if ($dbInitialized && $currentUser._id) void MediaListStore.sendOfflineMutations();
  });

  // Replay the offline queue every time the API becomes reachable again. This lives at the
  // app root rather than in a pane so it keeps working whichever view happens to be mounted.
  const unsubscribeReconnect = onReconnect(() => {
    // The connection is new, so don't make the queue serve out a backoff earned while the
    // old one was failing.
    MediaListStore.resetRetryDelay();
    void MediaListStore.sendOfflineMutations();
  });

  onDestroy(unsubscribeReconnect);

  const unsubscribeAddPlay = on("addPlay", (vars) => {
    MediaListStore.addPlay(vars);
  });

  onDestroy(unsubscribeAddPlay);
</script>

{#if $dbInitialized}
  <Toaster />
  <AppNotificationProvider>
    <Tooltip.Provider delayDuration={200}>
      <main class="h-screen overflow-hidden bg-zinc-300 dark:bg-zinc-800">
        <AppMediaEditDialog />
        <AppPreferencesDialog />
        <AppSyncDbDialog />
        <AppYoutubeDialog />
        <AppFailedChangesDialog />
        {#if $fetchingUser}
          <CircularProgress
            class="mt-[50%] flex justify-center justify-items-center"
            size={32}
            strokeWidth={4}
            color="#e4e4e7"
            bgColor="#00000000"
            indeterminate />
        {:else if $signup}
          <AppSignUp />
        {:else if $currentUser._id}
          <AppMain />
        {:else}
          <AppLogin />
        {/if}
      </main>
    </Tooltip.Provider>
  </AppNotificationProvider>
{:else}
  <main
    class="flex h-screen items-center justify-center overflow-hidden bg-zinc-300 dark:bg-zinc-800">
    <CircularProgress
      class="flex justify-center justify-items-center"
      size={32}
      strokeWidth={4}
      color="#e4e4e7"
      bgColor="#00000000"
      indeterminate />
  </main>
{/if}
