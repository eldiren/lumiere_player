<script lang="ts">
  import { getContextClient } from "@urql/svelte";
  import { NavOperationType } from "../interfaces/navnotification";
  import { StarRating } from "./lumiere-ui";
  import { Accordion, Button } from "bits-ui";
  import { MediaType, MediaUpdateType } from "../interfaces/media";
  import AppImgCarousel from "./AppImgCarousel.svelte";

  import {
    openInfo,
    editMedia,
    navNotifications,
    playlist,
    appDrawerOpen,
    database
  } from "./AppStore.svelte";

  const client = getContextClient();
  let collectionPanelOpen = $state(false);
  let rating: number = $state(0);

  const handleRatingChange = () => {
    database.changeRating(client, {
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

  $effect(() => {
    $editMedia.length && (rating = ($editMedia[0].rating / 100) * 5);
  });
</script>

{#if $editMedia.length && $editMedia[0]._id}
  <section class="flex min-h-0 flex-1 flex-col">
    <ul class="shadow-[0_5px_8px] shadow-black/50">
      <StarRating class="px-4 py-2" bind:value={rating} onchange={handleRatingChange} />
      <li>
        <Button.Root
          class="w-full p-4 text-left text-zinc-800 hover:bg-zinc-600 dark:text-zinc-200"
          onclick={() => database.addQuickPlay({ mediaID: [$editMedia[0]._id] })}
          >Add To Quick Play</Button.Root
        >
      </li>
      <li>
        <Button.Root
          class="w-full p-4 text-left text-zinc-800 hover:bg-zinc-600 dark:text-zinc-200"
          onclick={() => {
            openInfo.set(true);
            appDrawerOpen.set(false);
          }}>Info</Button.Root
        >
      </li>
      <li>
        <Button.Root
          class="w-full p-4 text-left text-zinc-800 hover:bg-zinc-600 dark:text-zinc-200"
          onclick={handleDownloadMedia}>Download</Button.Root
        >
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
              playlist.set({
                id: albumData.parent._id,
                name: albumData.parent.name,
                mediaType: MediaType.Album,
                offsetID: ""
              });
            }
            appDrawerOpen.set(false);
          }}>Go to Album</Button.Root
        >
      </li>
      <li>
        <Accordion.Root type="single">
          <Accordion.Item>
            <Accordion.Header>
              <Accordion.Trigger class="flex w-full flex-row items-center p-4 hover:bg-zinc-600">
                <p class="text-zinc-800 dark:text-zinc-200">Show in Collection</p>
                <Button.Root onclick={() => (collectionPanelOpen = !collectionPanelOpen)}>
                  <i class="material-icons text-zinc-800 dark:text-zinc-200"
                    >{collectionPanelOpen ? "expand_less" : "expand_more"}</i
                  >
                </Button.Root>
              </Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Content>
              <ul>
                {#each $editMedia[0].parents as p}
                  <li>
                    <Button.Root
                      onclick={() => {
                        playlist.set({
                          id: p.parent._id,
                          name: p.parent.name,
                          mediaType: MediaType.Playlist,
                          offsetID: $editMedia[0]._id
                        });
                      }}>{p.parent.name}</Button.Root
                    >
                  </li>
                {/each}
              </ul>
            </Accordion.Content>
          </Accordion.Item>
        </Accordion.Root>
      </li>
      <li>
        <Button.Root
          class="w-full p-4 text-left text-zinc-800 hover:bg-zinc-600 dark:text-zinc-200"
          onclick={() => {
            database.deleteMedia(client, { mediaID: [$editMedia[0]._id] });
            appDrawerOpen.set(false);
          }}>Delete</Button.Root
        >
      </li>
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
          }))}
        />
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
