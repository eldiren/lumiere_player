<script lang="ts">
  import AppMediaListItem from "./AppMediaListItem.svelte";
  import { CircularProgress } from "./lumiere-ui";
  import { Button } from "bits-ui";
  import { flip } from "svelte/animate";
  import { MediaType, type Media, IDQuickPlay, IDTrash } from "../interfaces/media";
  import { NavOperationType } from "../interfaces/navnotification";
  import { viewport } from "../utils/useViewportAction";
  import { isOnline } from "../utils/connectivity";
  import { untrack, tick } from "svelte";
  import { dndzone, type DndEvent } from "svelte-dnd-action";

  import {
    toggleNextMedia,
    togglePrevMedia,
    currentMedia,
    editMedia,
    openInfo,
    appDrawerOpen,
    mediaListHead,
    isPlaylistEnd,
    collectionStack,
    MediaListStore,
    navNotifications,
    currentUser,
    shuffleMode,
    repeatMode,
    shuffleOrder,
    buildShuffleOrder
  } from "./AppStore.svelte";

  // Bulk offline download is desktop-only — it writes into the Electron local
  // media directory. Web has no such directory, so hide the action there.
  const isElectron = typeof window.api !== "undefined";

  interface Props {
    class?: string;
    style?: string;
  }

  const flipDurationMs = 200;

  let { style, class: className }: Props = $props();
  let showSelect = $state(false);

  let dragDisabled = $derived(
    !([MediaType.Playlist, MediaType.Collection] as MediaType[]).includes(
      $collectionStack.currentScreen.playlist.mediaType
    )
  );
  let listItems: Media[] = $state([]);
  let selected: { [index: string]: boolean } = $state({});
  let diskHeads: { head: string; idx: number }[];

  const updateList = () => {
    selected = {};
    diskHeads = [];
    listItems = $collectionStack.currentScreen.data.slice();

    if ($collectionStack.currentScreen.playlist.mediaType === MediaType.Album) {
      let oldDiskNumber = -1;

      listItems.forEach((mItem, idx) => {
        let dIdx = mItem.metadata.findIndex((m) => m.name === "diskNumber");
        let dnIdx = mItem.metadata.findIndex((m) => m.name === "diskName");

        if (dIdx > -1) {
          const diskNumber = mItem.metadata[dIdx].value;
          if (diskNumber !== oldDiskNumber) {
            oldDiskNumber = diskNumber;
            dnIdx > -1
              ? diskHeads.push({ head: mItem.metadata[dnIdx].value, idx })
              : diskHeads.push({ head: `Disk ${diskNumber}`, idx });
          }
        }
      });
    }
  };

  const handleOpenInfo = () => {
    const infoMedia = Object.keys(selected)
      .filter((key) => selected[key])
      .reduce((acc, key) => {
        const m = listItems.find((item) => item._id === key);

        if (m) acc.push(m);
        return acc;
      }, [] as Media[]);

    editMedia.set(infoMedia);
    openInfo.set(true);
  };

  const handleConsider = (evt: CustomEvent<DndEvent<Media>>) => {
    listItems = evt.detail.items;
  };

  const handleOnDragEnd = (evt: CustomEvent<DndEvent<Media>>) => {
    listItems = evt.detail.items;

    if (
      ([MediaType.Playlist, MediaType.Collection] as MediaType[]).includes(
        $collectionStack.currentScreen.playlist.mediaType
      )
    ) {
      const media: Media[] = $collectionStack.currentScreen.data;
      if (media) {
        const srcIdx = media.findIndex((m) => m._id === evt.detail.info.id);
        const destIdx = evt.detail.items.findIndex((m: Media) => m._id === evt.detail.info.id);
        const pIdx = media[destIdx].parents.findIndex(
          (p) => p.parent._id === $collectionStack.currentScreen.playlist.id
        );

        if (srcIdx > -1 && destIdx > -1) {
          if ($collectionStack.currentScreen.playlist.id === IDQuickPlay)
            $collectionStack.currentScreen.reorderQuickPlay({
              mediaID: evt.detail.info.id,
              destinationIdx: destIdx,
              after: srcIdx < destIdx
            });
          else if (pIdx > -1)
            $collectionStack.currentScreen.reorderPlaylist({
              playlist: {
                id: $collectionStack.currentScreen.playlist.id,
                name: $collectionStack.currentScreen.playlist.name,
                mediaType: $collectionStack.currentScreen.playlist.mediaType
              },
              mediaID: evt.detail.info.id,
              destinationOrder: media[destIdx].parents[pIdx].order,
              after: srcIdx < destIdx
            });
        }
      }
    }
  };

  const handleSelectAll = () => {
    listItems.map((m) => (selected[m._id] = true));
  };

  // Queue every synced item in this collection/album/playlist for offline
  // download. The notification provider drains the queue sequentially, reporting
  // progress like uploads and pointing each item at its on-disk copy when done.
  const handleDownloadAll = () => {
    $collectionStack.currentScreen.data.forEach((m) => {
      const mediaUri = m.metadata.find((e) => e.name === "location")?.value;

      // Skip containers / items with no downloadable file and anything already
      // on disk (localLocation set) — don't re-download what we have.
      if (!mediaUri || MediaListStore.isLocal(m._id)) return;

      navNotifications.addNavNotification({
        id: crypto.randomUUID(),
        file: null,
        note: `Downloading ${m.name}`,
        operation: NavOperationType.Download,
        url: mediaUri,
        extraInfo: { id: m._id },
        completed: false,
        loaded: 0,
        total: 0,
        failed: false
      });
    });
  };

  // The "Recently Deleted" recycle bin — admin only — gets bespoke Restore / Empty actions.
  let isTrash = $derived($collectionStack.currentScreen.playlist.id === IDTrash);

  const selectedIds = () => Object.keys(selected).filter((key) => selected[key]);

  const handleRestore = () => {
    const ids = selectedIds();
    if (ids.length) $collectionStack.currentScreen.restoreMedia(ids);
    showSelect = false;
  };

  const diskHead = (idx: number): string => {
    const hIdx = diskHeads.findIndex((h) => h.idx === idx);

    return hIdx > -1 ? diskHeads[hIdx].head : "";
  };

  $effect(() => {
    const screen = $collectionStack.currentScreen;
    if (!screen.playlist.name) return;

    const target = screen.playlist.offsetID;
    // If the reveal target is already in this collection's cached item list, skip the full sync
    // and just resolve/page normally — we can jump straight to it. Otherwise ("Show in Collection"
    // on an item not yet loaded) load the whole collection at once (limit 0) so the target row is
    // guaranteed present, then scroll to it below. Normal navigation pages in 10 at a time.
    const cached = target ? MediaListStore.isMediaInPlaylist(screen.playlist.id, target) : false;

    screen.getPlaylistMedia({
      playlist: {
        id: screen.playlist.id,
        name: screen.playlist.name,
        mediaType: screen.playlist.mediaType
      },
      limit: target && !cached ? 0 : 10,
      mediaID: ""
    });
  });

  // Scroll to and briefly highlight the "Show in Collection" target once its collection has
  // finished loading. Each screen is revealed at most once (tracked by identity) so paging or
  // re-renders don't re-trigger the scroll.
  const revealedScreens = new WeakSet<object>();

  $effect(() => {
    const screen = $collectionStack.currentScreen;
    const target = screen.playlist.offsetID;

    if (
      target &&
      !screen.syncing &&
      !screen.fetching &&
      screen.data.some((m) => m._id === target) &&
      !revealedScreens.has(screen)
    ) {
      revealedScreens.add(screen);

      tick().then(() => {
        const el = document.getElementById(`media-row-${target}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          el.classList.add("reveal-highlight");
          setTimeout(() => el.classList.remove("reveal-highlight"), 2000);
        }
      });
    }
  });

  $effect(() => {
    if ($collectionStack.currentScreen.data)
      untrack(() => {
        updateList();
      });
  });

  $effect(() => {
    if ($togglePrevMedia || $toggleNextMedia) {
      const data = $collectionStack.currentScreen.data;

      // Resolve the play order: shuffled ids while shuffle is on, otherwise the
      // natural list order. Rebuild a stale shuffle order (the queue grew via
      // paging, or the current track fell out of it) so newly-loaded items are
      // included and we never lose our place.
      let order: string[];
      if ($shuffleMode) {
        if ($shuffleOrder.length !== data.length || !$shuffleOrder.includes($currentMedia._id))
          shuffleOrder.set(buildShuffleOrder(data, $currentMedia._id));
        order = $shuffleOrder;
      } else {
        order = data.map((e: Media) => e._id);
      }

      const pos = order.findIndex((id) => id === $currentMedia._id);

      if ($togglePrevMedia) {
        // Wrap to the end only when repeating the whole queue.
        let prevPos = pos - 1;
        if (prevPos < 0 && $repeatMode === 1) prevPos = order.length - 1;
        const prevId = order[prevPos];
        if (prevId) MediaListStore.getMedia(prevId, true);
        togglePrevMedia.set(false);
      }

      if ($toggleNextMedia) {
        // Wrap to the start only when repeating the whole queue; otherwise
        // stop at the end (undefined id → no-op).
        let nextPos = pos + 1;
        if (nextPos >= order.length && $repeatMode === 1) nextPos = 0;
        const nextId = order[nextPos];
        if (nextId) MediaListStore.getMedia(nextId, true);
        toggleNextMedia.set(false);
      }
    }
  });

  $effect(() => {
    if (!showSelect) selected = {};
  });
</script>

<section class={`${className} flex flex-col`} {style}>
  <div
    id="Subheader"
    class="sticky top-0 flex items-center justify-between bg-zinc-100 p-2 dark:bg-black"
    style="z-index: 1;">
    <div class="flex flex-row items-center gap-2">
      {#if $collectionStack.screens.length > 1}
        <Button.Root
          class="rounded-sm bg-zinc-400 px-4 py-1 hover:bg-zinc-400/85"
          onclick={() => {
            collectionStack.prev();
          }}>
          <p class="text-zinc-800 dark:text-zinc-200">Back</p>
        </Button.Root>
      {/if}
      <p class="text-zinc-800 dark:text-zinc-200">
        {$collectionStack.currentScreen.playlist.name}
      </p>
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full hover:bg-zinc-400 disabled:opacity-40"
        disabled={!$isOnline}
        onclick={() => {
          $collectionStack.currentScreen.refreshPlaylistMedia({
            playlist: {
              id: $collectionStack.currentScreen.playlist.id,
              name: $collectionStack.currentScreen.playlist.name,
              mediaType: $collectionStack.currentScreen.playlist.mediaType
            },
            limit: 10,
            mediaID: ""
          });
        }}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200"> refresh </i>
      </Button.Root>
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        onclick={() => {
          editMedia.set($mediaListHead ? [$mediaListHead] : []);
          appDrawerOpen.set(true);
        }}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200"> menu </i>
      </Button.Root>
      <Button.Root
        class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        disabled={$collectionStack.currentScreen.syncing || !$isOnline}
        onclick={() => {
          $collectionStack.currentScreen.getPlaylistMedia({
            playlist: {
              id: $collectionStack.currentScreen.playlist.id,
              name: $collectionStack.currentScreen.playlist.name,
              mediaType: $collectionStack.currentScreen.playlist.mediaType
            },
            mediaID: "",
            limit: 0
          });
        }}>
        {#if $collectionStack.currentScreen.syncing}
          <CircularProgress
            size={20}
            strokeWidth={3}
            color="#e4e4e7"
            bgColor="#00000000"
            indeterminate />
        {:else}
          <i class="material-icons text-zinc-800 dark:text-zinc-200"> cloud_sync </i>
        {/if}
      </Button.Root>
      {#if isElectron}
        <Button.Root
          class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
          onclick={handleDownloadAll}>
          <i class="material-icons text-zinc-800 dark:text-zinc-200">download_for_offline </i>
        </Button.Root>
      {/if}
      {#if $collectionStack.currentScreen.fetching}
        <CircularProgress
          size={32}
          strokeWidth={4}
          color="#e4e4e7"
          bgColor="#00000000"
          indeterminate />
      {/if}
      {#if showSelect}
        <Button.Root
          class="rounded-sm bg-zinc-400 px-4 py-1 hover:bg-zinc-400/85"
          onclick={() => handleSelectAll()}>
          <p class="text-zinc-800 dark:text-zinc-200">Select All</p>
        </Button.Root>
      {/if}
    </div>
    <div class="flex items-center gap-2">
      {#if isTrash && showSelect}
        <Button.Root
          class="rounded-sm bg-green-600 px-4 py-1 text-white hover:bg-green-600/85"
          onclick={handleRestore}>
          <p>Restore</p>
        </Button.Root>
      {/if}
      {#if isTrash && $currentUser.isAdmin}
        <Button.Root
          class="rounded-sm bg-red-600 px-4 py-1 text-white hover:bg-red-600/85"
          disabled={!$collectionStack.currentScreen.data.length}
          onclick={() => $collectionStack.currentScreen.emptyTrash()}>
          <p>Empty Trash</p>
        </Button.Root>
      {/if}
      <Button.Root
        class="rounded-sm bg-zinc-400 px-4 py-1 hover:bg-zinc-400/85"
        onclick={() => (showSelect = !showSelect)}>
        {#if showSelect}
          <p class="text-zinc-800 dark:text-zinc-200">Cancel</p>
        {:else}
          <p class="text-zinc-800 dark:text-zinc-200">Select</p>
        {/if}
      </Button.Root>
      {#if showSelect && !isTrash}
        <Button.Root
          class="flex items-center rounded-full hover:bg-zinc-400"
          onclick={handleOpenInfo}
          ><i class="material-icons text-zinc-800 dark:text-zinc-200"> more_vert </i></Button.Root>
      {/if}
    </div>
  </div>
  {#snippet itemRow(media: Media, idx: number)}
    {#if diskHead(idx)}
      <p class="text-zinc-800 dark:text-zinc-200">{diskHead(idx)}</p>
    {/if}
    <AppMediaListItem
      {media}
      selected={selected[media._id] ?? false}
      onselect={(value) => (selected[media._id] = value)}
      {showSelect} />
  {/snippet}
  <ul>
    {#if $collectionStack.currentScreen.data.length}
      {#if dragDisabled}
        <!-- Reordering is disabled for these lists (Library, Albums, smart playlists), which are also
             the largest. Skip svelte-dnd-action entirely and let the browser skip layout/paint for
             off-screen rows via content-visibility, so huge lists stay responsive. -->
        <div id="mediaList" data-id="mediaList">
          {#each listItems as media, idx (media._id)}
            <div class="cv-row" id={`media-row-${media._id}`}>
              {@render itemRow(media, idx)}
            </div>
          {/each}
        </div>
      {:else}
        <div
          id="mediaList"
          data-id="mediaList"
          use:dndzone={{
            items: listItems,
            dragDisabled,
            flipDurationMs
          }}
          onconsider={handleConsider}
          onfinalize={handleOnDragEnd}>
          {#each listItems as media, idx (media._id)}
            <div animate:flip={{ duration: flipDurationMs }} id={`media-row-${media._id}`}>
              {@render itemRow(media, idx)}
            </div>
          {/each}
        </div>
      {/if}
      {#if $isOnline && $collectionStack.currentScreen.data.length && !$collectionStack.currentScreen.fetching && !$isPlaylistEnd}
        <div
          use:viewport
          onenter={() => {
            $collectionStack.currentScreen.getPlaylistMedia({
              playlist: {
                id: $collectionStack.currentScreen.playlist.id,
                name: $collectionStack.currentScreen.playlist.name,
                mediaType: $collectionStack.currentScreen.playlist.mediaType
              },
              mediaID: $collectionStack.currentScreen.data.slice(-1)[0]._id,
              limit: 10
            });
          }}>
        </div>
      {/if}
    {:else}
      <p class="p-4 text-zinc-800 dark:text-zinc-200">No Media</p>
    {/if}
  </ul>
</section>

<style>
  /* Browser-native virtualization: off-screen rows skip layout/paint. The intrinsic size reserves
     each row's height so the scrollbar stays accurate before a row has been rendered. */
  .cv-row {
    content-visibility: auto;
    contain-intrinsic-size: auto 74px;
  }

  /* Transient flash on the row revealed by "Show in Collection". */
  :global(.reveal-highlight) {
    animation: reveal-flash 2s ease-out;
  }

  @keyframes reveal-flash {
    0%,
    25% {
      background-color: rgba(96, 165, 250, 0.45);
    }
    100% {
      background-color: transparent;
    }
  }
</style>
