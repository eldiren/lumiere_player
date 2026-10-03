<script lang="ts">
  import { FormInput, CircularProgress } from "$lib/components/lumiere-ui";
  import AppMediaListItem from "$lib/components/AppMediaListItem.svelte";
  import { viewport } from "$lib/client/useViewportAction";
  import { MediaListStore } from "$lib/stores/app.svelte";

  let searchInput = $state("");
  let searchQuery = $state("");
  let searchOffset = $state(0);
  let timer: ReturnType<typeof setTimeout>;
  let database = new MediaListStore();

  $effect(() => {
    if (searchQuery)
      database.searchMedia({
        query: searchQuery,
        limit: 10,
        offset: searchOffset
      });
  });

  const searchMedia = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      searchQuery = searchInput;
      searchOffset = 0;
    }, 1500);
  };
</script>

<section class="flex flex-col items-center justify-between">
  <div class="sticky top-0 z-10 flex w-full items-center justify-end self-end bg-black">
    <div class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400">
      <i class="material-icons text-zinc-800 dark:text-zinc-200">search</i>
    </div>

    <FormInput
      class="z-20 w-full p-2"
      onkeyup={searchMedia}
      name="search"
      bind:value={searchInput} />
  </div>
  <div class="min-h-0 w-full overflow-y-scroll">
    <ul>
      {#if database.data && database.data.length > 0}
        {#each database.data as res (res._id)}
          <AppMediaListItem media={res} selected={false} showSelect={false} />
        {/each}
      {:else}
        <p class="p-4 text-zinc-800 dark:text-zinc-200">No results</p>
      {/if}
      {#if database.fetching}
        <CircularProgress
          size={32}
          strokeWidth={4}
          color="#e4e4e7"
          bgColor="#00000000"
          indeterminate />
      {:else}
        <div
          class="h-2"
          use:viewport
          onenter={() => {
            searchOffset = database.data.length || 0;
          }}>
        </div>
      {/if}
    </ul>
  </div>
</section>
