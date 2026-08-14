<script lang="ts">
  import { NavOperationType } from "../interfaces/navnotification";
  import { StarRating } from "./lumiere-ui";
  import { Accordion, Button } from "bits-ui";
  import { MediaType, MediaUpdateType } from "../interfaces/media";
  import AppImgCarousel from "./AppImgCarousel.svelte";
  import toast from "svelte-french-toast";

  import {
    openInfo,
    editMedia,
    navNotifications,
    appDrawerOpen,
    MediaListStore,
    collectionStack,
    activeView,
    currentUser
  } from "./AppStore.svelte";

  let collectionPanelOpen = $state(false);
  let rating: number = $state(0);
  let deleteConfirmOpen = $state(false);

  // Albums/playlists/collections own other media, so deleting one prompts whether to
  // also delete its contents; leaves delete straight away.
  const isContainer = (m: { mediaType: MediaType }) =>
    ([MediaType.Album, MediaType.Playlist, MediaType.Collection] as MediaType[]).includes(
      m.mediaType
    );

  const handleDelete = () => {
    if (isContainer($editMedia[0])) {
      deleteConfirmOpen = true;
    } else {
      MediaListStore.deleteMedia({ mediaID: [$editMedia[0]._id] });
      appDrawerOpen.set(false);
    }
  };

  const confirmDelete = (deleteChildren: boolean) => {
    MediaListStore.deleteMedia({ mediaID: [$editMedia[0]._id], deleteChildren });
    deleteConfirmOpen = false;
    appDrawerOpen.set(false);
  };

  const handleRatingChange = () => {
    MediaListStore.changeRating({
      mediaID: $editMedia[0]._id,
      rating: (rating * 100) / 5
    });
  };

  const handleDownloadMedia = () => {
    const mediaUri = $editMedia[0].metadata.find((e: any) => e.name === "location")?.value;

    if (mediaUri) {
      navNotifications.addNavNotification({
        id: crypto.randomUUID(),
        file: null,
        note: `Downloading ${$editMedia[0].name}`,
        operation: NavOperationType.Download,
        url: mediaUri,
        extraInfo: {
          id: $editMedia[0]._id
        },
        completed: false,
        loaded: 0,
        total: 0,
        failed: false
      });
    }

    appDrawerOpen.set(false);
  };

  // Delete the on-disk copy and go back to streaming this item. The store only
  // clears the local path if the file was actually removed, so a failure leaves
  // the entry — and this button — as downloaded.
  const handleClearDownload = () => {
    MediaListStore.removeStorageMedia($editMedia[0]._id).catch(() =>
      toast.error(`Could not clear the download for ${$editMedia[0].name}`)
    );

    appDrawerOpen.set(false);
  };

  $effect(() => {
    $editMedia.length && (rating = ($editMedia[0].rating / 100) * 5);
  });
</script>

{#if deleteConfirmOpen && $editMedia.length}
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
    role="presentation"
    onclick={() => (deleteConfirmOpen = false)}>
    <div
      class="m-4 flex max-w-sm flex-col gap-4 rounded-md bg-zinc-100 p-6 shadow-lg dark:bg-zinc-800"
      role="dialog"
      tabindex="-1"
      onclick={(e) => e.stopPropagation()}
      onkeydown={() => {}}>
      <p class="text-zinc-800 dark:text-zinc-200">
        Delete <span class="font-semibold">{$editMedia[0].name}</span>. Also delete everything
        inside it?
      </p>
      <div class="flex flex-col gap-2">
        <Button.Root
          class="rounded-sm bg-red-600 px-4 py-2 text-white hover:bg-red-600/85"
          onclick={() => confirmDelete(true)}>Delete it and its contents</Button.Root>
        <Button.Root
          class="rounded-sm bg-zinc-400 px-4 py-2 text-zinc-800 hover:bg-zinc-400/85"
          onclick={() => confirmDelete(false)}>Delete it only (keep contents)</Button.Root>
        <Button.Root
          class="rounded-sm px-4 py-2 text-zinc-800 hover:bg-zinc-300 dark:text-zinc-200 dark:hover:bg-zinc-600"
          onclick={() => (deleteConfirmOpen = false)}>Cancel</Button.Root>
      </div>
    </div>
  </div>
{/if}

{#if $editMedia.length && $editMedia[0]._id}
  <section class="flex min-h-0 flex-1 flex-col">
    <ul class="shadow-[0_5px_8px] shadow-black/50">
      <StarRating class="px-4 py-2" bind:value={rating} onchange={handleRatingChange} />
      <li>
        <Button.Root
          class="w-full p-4 text-left text-zinc-800 hover:bg-zinc-600 dark:text-zinc-200"
          onclick={() => MediaListStore.addQuickPlay({ mediaID: [$editMedia[0]._id] })}
          >Add To Quick Play</Button.Root>
      </li>
      <li>
        <Button.Root
          class="w-full p-4 text-left text-zinc-800 hover:bg-zinc-600 dark:text-zinc-200"
          onclick={() => {
            openInfo.set(true);
            appDrawerOpen.set(false);
          }}>Info</Button.Root>
      </li>
      <li>
        <!-- Already on disk (desktop only) — offer to remove it instead of re-fetching it. -->
        {#if $editMedia[0].localLocation}
          <Button.Root
            class="w-full p-4 text-left text-zinc-800 hover:bg-zinc-600 dark:text-zinc-200"
            onclick={handleClearDownload}>Clear Download</Button.Root>
        {:else}
          <Button.Root
            class="w-full p-4 text-left text-zinc-800 hover:bg-zinc-600 dark:text-zinc-200"
            onclick={handleDownloadMedia}>Download</Button.Root>
        {/if}
      </li>
      <li>
        <Button.Root
          class="w-full p-4 text-left text-zinc-800 hover:bg-zinc-600 dark:text-zinc-200"
          disabled={$editMedia[0].parents.filter((p) => p.parent.mediaType === MediaType.Album)
            .length < 1}
          onclick={() => {
            const albumData = $editMedia[0].parents.find(
              (p) => p.parent.mediaType === MediaType.Album
            );
            if (albumData) {
              collectionStack.add({
                id: albumData.parent._id,
                name: albumData.parent.name,
                mediaType: MediaType.Album,
                offsetID: ""
              });
            }
            appDrawerOpen.set(false);
          }}>Go to Album</Button.Root>
      </li>
      <li>
        <Accordion.Root type="single">
          <Accordion.Item>
            <Accordion.Header>
              <Accordion.Trigger class="flex w-full flex-row items-center p-4 hover:bg-zinc-600">
                <p class="text-zinc-800 dark:text-zinc-200">Show in Collection</p>
                <Button.Root onclick={() => (collectionPanelOpen = !collectionPanelOpen)}>
                  <i class="material-icons text-zinc-800 dark:text-zinc-200"
                    >{collectionPanelOpen ? "expand_less" : "expand_more"}</i>
                </Button.Root>
              </Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Content>
              <ul>
                {#each $editMedia[0].parents as p}
                  <li>
                    <Button.Root
                      class="flex w-full flex-row items-center p-4 pl-6 hover:bg-zinc-600"
                      onclick={() => {
                        // Open the containing collection and reveal this item within it.
                        // offsetID marks the item to scroll to; the list view full-syncs so the
                        // target is loaded no matter how deep it sits. Switch to the media pane in
                        // case we're on Recommendations, and close the drawer so the row is visible.
                        activeView.set("media");
                        collectionStack.add({
                          id: p.parent._id,
                          name: p.parent.name,
                          mediaType: p.parent.mediaType,
                          offsetID: $editMedia[0]._id
                        });
                        appDrawerOpen.set(false);
                      }}
                      ><p class="text-zinc-800 dark:text-zinc-200">{p.parent.name}</p></Button.Root>
                  </li>
                {/each}
              </ul>
            </Accordion.Content>
          </Accordion.Item>
        </Accordion.Root>
      </li>
      {#if $currentUser.isAdmin}
        <li>
          <Button.Root
            class="w-full p-4 text-left text-red-500 hover:bg-red-600"
            onclick={handleDelete}>Delete</Button.Root>
        </li>
      {/if}
    </ul>
    <div class="m-4 flex min-h-0 flex-1 flex-col gap-2">
      <div>
        <p class="py-2 font-semibold text-zinc-800 dark:text-zinc-200">Artwork</p>
        <AppImgCarousel
          artList={$editMedia[0].artwork.map((a) => ({
            fileName: a,
            file: null,
            fileData: "",
            edit: MediaUpdateType.Unchanged
          }))} />
      </div>
      <div class="flex min-h-0 flex-1 flex-col">
        <p class="py-2 font-semibold text-zinc-800 dark:text-zinc-200">Description</p>
        <p class="flex min-h-0 flex-1 overflow-y-scroll text-zinc-800 dark:text-zinc-200">
          {$editMedia[0].description}
        </p>
      </div>
    </div>
  </section>
{:else}
  <p class="text-zinc-800 dark:text-zinc-200">No media selected</p>
{/if}
