<script lang="ts">
  import { FormInput, CircularProgress } from "./lumiere-ui";
  import AppMediaListItem from "./AppMediaListItem.svelte";
  import { emptyUser, type LogoutMutationData } from "../interfaces/user";
  import { logoutMutation } from "../graphql";
  import { viewport } from "../utils/useViewportAction";
  import { fetchGraphQL } from "../utils/fetchGraphQL";
  import { currentUser, database, searchList } from "./AppStore.svelte";

  let playlistType = $state(2);
  let playlistName = $state("");
  let searchInput = $state("");
  let searchQuery = $state("");
  let searchOffset = $state(0);
  let timer: NodeJS.Timeout;

  const logoutUser = () => {
    fetchGraphQL<LogoutMutationData, {}>(logoutMutation).then((res) => {
      currentUser.set(emptyUser);
      localStorage.removeItem("user");
      database.resetStore();
    });
  };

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
      {#if $searchList.data && $searchList.data.length > 0}
        {#each $searchList.data as res (res._id)}
          <AppMediaListItem media={res} selected={false} showSelect={false} />
        {/each}
      {:else}
        <p class="p-4 text-zinc-800 dark:text-zinc-200">No results</p>
      {/if}
      {#if $searchList.fetching}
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
            searchOffset = $searchList.data.length || 0;
          }}>
        </div>
      {/if}
    </ul>
  </div>
</section>
