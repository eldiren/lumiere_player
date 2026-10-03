<script lang="ts">
  import { onDestroy } from "svelte";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { Tooltip } from "bits-ui";
  import { Toaster } from "svelte-french-toast";
  import { overrideItemIdKeyNameBeforeInitialisingDndZones } from "svelte-dnd-action";
  import { CircularProgress } from "$lib/components/lumiere-ui";
  import AppMediaEditDialog from "$lib/components/AppMediaEditDialog.svelte";
  import AppPreferencesDialog from "$lib/components/AppPreferencesDialog.svelte";
  import AppFailedChangesDialog from "$lib/components/AppFailedChangesDialog.svelte";
  import AppNotificationProvider from "$lib/components/AppNotificationProvider.svelte";
  import { emptyUser, type User } from "$lib/interfaces/user";
  import { IDLibrary, MediaType } from "$lib/interfaces/media";
  import { on } from "$lib/client/eventBus";
  import { onReconnect } from "$lib/client/connectivity";
  import { readStorage } from "$lib/client/storage";
  import {
    collectionStack,
    currentUser,
    dbInitialized,
    MediaListStore
  } from "$lib/stores/app.svelte";

  let { children } = $props();

  // Routes a signed-out visitor may see; everything else in the app needs a user.
  const PUBLIC_ROUTES = ["/login", "/signup"];

  // The last signed-in user is cached so an offline reload stays in the app instead of
  // bouncing to the login screen. The session cookie is still what the API trusts.
  currentUser.set(readStorage<User | null>("user", null) ?? emptyUser);

  overrideItemIdKeyNameBeforeInitialisingDndZones("_id");

  $effect(() => {
    if (!$dbInitialized) return;

    const isPublic = PUBLIC_ROUTES.includes(page.url.pathname);

    if (!$currentUser._id && !isPublic) goto("/login", { replaceState: true });
    else if ($currentUser._id && isPublic) goto("/", { replaceState: true });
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

  // Replay the offline queue every time the API becomes reachable again. This lives in the
  // app layout rather than in a pane so it keeps working whichever view happens to be mounted.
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

<svelte:head>
  <meta name="color-scheme" content="light dark" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-title" content="Lumiere Player" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black" />
  <link rel="manifest" href="/manifest.json" />
</svelte:head>

{#if $dbInitialized}
  <Toaster />
  <AppNotificationProvider>
    <Tooltip.Provider delayDuration={200}>
      <main class="h-screen overflow-hidden bg-zinc-300 dark:bg-zinc-800">
        <AppMediaEditDialog />
        <AppPreferencesDialog />
        <AppFailedChangesDialog />
        {@render children()}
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
