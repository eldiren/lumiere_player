<script lang="ts">
  import { Button } from "bits-ui";
  import { CircularProgress } from "$lib/components/lumiere-ui";
  import { getRecommendationsQuery } from "$lib/client/graphql";
  import { fetchGraphQL } from "$lib/client/fetchGraphQL";
  import { isOnline } from "$lib/client/connectivity";
  import {
    MediaType,
    type Media,
    type RecommendationItem,
    type Recommendations,
    type GetRecommendationsData,
    type GetRecommendationsVars
  } from "$lib/interfaces/media";
  import {
    MediaListStore,
    collectionStack,
    activeView,
    listenBrainzToken
  } from "$lib/stores/app.svelte";
  import UnknownMusic from "$lib/assets/unknown_music.png";
  import UnknownCollection from "$lib/assets/unknown_collection.png";

  interface Props {
    class?: string;
    style?: string;
  }

  let { style, class: className }: Props = $props();

  let recommendations: Recommendations = $state({ albums: [], artists: [], songs: [] });
  let fetching = $state(false);

  const getArt = (media: Media, fallback: string) =>
    media.artwork && media.artwork.length ? media.artwork[0] : fallback;

  const getArtist = (media: Media) => media.metadata?.find((m) => m.name === "artist")?.value || "";

  const fetchRecommendations = () => {
    fetching = true;
    fetchGraphQL<GetRecommendationsData, GetRecommendationsVars>(getRecommendationsQuery, {
      listenBrainzToken: $listenBrainzToken || undefined,
      limit: 12
    })
      .then((res) => {
        if (res) recommendations = res.getRecommendations;
        fetching = false;
      })
      .catch(() => {
        fetching = false;
      });
  };

  const handleSelect = (item: RecommendationItem) => {
    // External (non-library) suggestions are display-only.
    if (!item.inLibrary) return;

    switch (item.media.mediaType) {
      case MediaType.AudioTrack:
      case MediaType.VideoTrack:
        MediaListStore.getMedia(item.media._id, true);
        break;
      case MediaType.Album:
      case MediaType.Playlist:
      case MediaType.Collection:
        collectionStack.add({
          id: item.media._id,
          name: item.media.name,
          mediaType: item.media.mediaType,
          offsetID: ""
        });
        activeView.set("media");
        break;
    }
  };

  // Recommendations are server-side only — there is nothing cached to fall back on — so
  // offline this waits rather than spending a request on every mount of the view. Reading
  // `$isOnline` also means the suggestions fill in by themselves once the API is back.
  $effect(() => {
    if ($isOnline) fetchRecommendations();
  });
</script>

{#snippet row(title: string, items: RecommendationItem[], fallback: string)}
  <div class="flex flex-col gap-2">
    <h3 class="px-4 pt-2 text-lg font-bold text-zinc-800 dark:text-zinc-200">{title}</h3>
    {#if items.length}
      <ul class="flex flex-row gap-4 overflow-x-auto px-4 pb-2">
        {#each items as item (item.media._id)}
          <li class="w-36 shrink-0">
            <Button.Root
              class="flex w-full flex-col items-start gap-1 rounded p-1 text-left hover:bg-zinc-200 dark:hover:bg-zinc-600"
              style={item.inLibrary ? "" : "cursor: default;"}
              onclick={() => handleSelect(item)}>
              <div
                class="relative flex h-36 w-36 items-center justify-center overflow-hidden rounded bg-zinc-200 dark:bg-zinc-700">
                <img
                  class="h-full w-full object-cover"
                  src={getArt(item.media, fallback)}
                  alt={item.media.name} />
                {#if !item.inLibrary && title != "Artists"}
                  <span
                    class="absolute right-1 bottom-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-white uppercase">
                    Not in library
                  </span>
                {/if}
              </div>
              <p class="line-clamp-2 w-full text-sm text-zinc-800 dark:text-zinc-200">
                {item.media.name}
              </p>
              {#if getArtist(item.media)}
                <p class="line-clamp-1 w-full text-xs text-zinc-500 dark:text-zinc-400">
                  {getArtist(item.media)}
                </p>
              {/if}
            </Button.Root>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="px-4 pb-2 text-sm text-zinc-500 dark:text-zinc-400">No recommendations</p>
    {/if}
  </div>
{/snippet}

<section class={`${className} flex flex-col`} {style}>
  <div
    id="Subheader"
    class="sticky top-0 flex items-center gap-2 bg-zinc-100 p-2 dark:bg-black"
    style="z-index: 1;">
    <p class="text-zinc-800 dark:text-zinc-200">Recommendations</p>
    <Button.Root
      class="flex h-8 w-8 items-center justify-center rounded-full hover:bg-zinc-400"
      onclick={() => fetchRecommendations()}>
      <i class="material-icons text-zinc-800 dark:text-zinc-200">refresh</i>
    </Button.Root>
    {#if fetching}
      <CircularProgress
        size={32}
        strokeWidth={4}
        color="#e4e4e7"
        bgColor="#00000000"
        indeterminate />
    {/if}
  </div>
  <div class="flex flex-col gap-4 py-2">
    {@render row("Albums", recommendations.albums, UnknownCollection)}
    {@render row("Artists", recommendations.artists, UnknownMusic)}
    {@render row("Songs", recommendations.songs, UnknownMusic)}
  </div>
</section>
