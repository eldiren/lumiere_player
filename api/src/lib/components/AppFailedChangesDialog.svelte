<script lang="ts">
  import { Button } from "bits-ui";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import moment from "moment";
  import {
    failedMutations,
    MediaListStore,
    mutationLabel,
    openFailedChanges
  } from "$lib/stores/app.svelte";

  // Changes the server rejected often enough that the queue gave up replaying them. They
  // are kept rather than deleted so the user can see what was lost and decide: retry, once
  // whatever was wrong with the server or the app version has been sorted, or discard.
</script>

<Dialog.Root bind:open={$openFailedChanges}>
  <Dialog.Content class="border-0 bg-zinc-300 shadow-lg dark:bg-zinc-800">
    <Dialog.Header>
      <Dialog.Title class="text-zinc-800 dark:text-zinc-200">Failed changes</Dialog.Title>
    </Dialog.Header>

    {#if $failedMutations.length}
      <p class="text-sm text-zinc-700 dark:text-zinc-400">
        These edits never reached the server. They are still applied on this device only.
      </p>

      <ul class="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
        {#each $failedMutations as mutation (mutation._id)}
          {@const target = MediaListStore.describeMutation(mutation)}
          {@const attempts = mutation.attempts ?? 0}
          <li class="flex flex-col gap-1 rounded-sm bg-zinc-400/40 p-2 dark:bg-zinc-900/60">
            <div class="flex items-start gap-2">
              <div class="min-w-0 flex-1">
                <p class="text-zinc-800 dark:text-zinc-200">
                  {mutationLabel(mutation.op)}
                  {#if target}
                    <span class="text-zinc-600 dark:text-zinc-400">— {target}</span>
                  {/if}
                </p>
                <p class="truncate text-sm text-red-700 dark:text-red-400">
                  {MediaListStore.mutationError(mutation)}
                </p>
                <p class="text-xs text-zinc-600 dark:text-zinc-500">
                  <!-- Entries queued by builds before `createdAt` existed have no age to show. -->
                  {#if mutation.createdAt}Made {moment(mutation.createdAt).fromNow()} ·
                  {/if}{attempts}
                  attempt{attempts === 1 ? "" : "s"}
                </p>
              </div>
              <div class="flex items-center">
                <Button.Root
                  class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
                  title="Retry"
                  onclick={() => MediaListStore.retryFailedMutation(mutation._id)}>
                  <i class="material-icons text-zinc-800 dark:text-zinc-200">refresh</i>
                </Button.Root>
                <Button.Root
                  class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
                  title="Discard"
                  onclick={() => MediaListStore.discardFailedMutation(mutation._id)}>
                  <i class="material-icons text-zinc-800 dark:text-zinc-200">delete</i>
                </Button.Root>
              </div>
            </div>
          </li>
        {/each}
      </ul>

      <div class="flex items-center gap-2">
        <Button.Root
          class="rounded-sm bg-zinc-500 px-4 py-1 text-black hover:bg-zinc-500/85"
          onclick={() => MediaListStore.retryAllFailed()}>Retry all</Button.Root>
        <Button.Root
          class="rounded-sm bg-red-800 px-4 py-1 text-white hover:bg-red-800/85"
          onclick={() => MediaListStore.discardAllFailed()}>Discard all</Button.Root>
      </div>
    {:else}
      <p class="text-zinc-800 dark:text-zinc-200">Nothing has failed to sync.</p>
    {/if}
  </Dialog.Content>
</Dialog.Root>
