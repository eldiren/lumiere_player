<script lang="ts">
  import { Button, Progress } from "bits-ui";
  import { navNotifications } from "$lib/stores/app.svelte";

  // `total` is 0 until the transfer reports its first progress event, so guard
  // the division — NaN would produce an invalid translateX on the bar.
  const progressFraction = (loaded: number, total: number) => {
    return total > 0 ? loaded / total : 0;
  };

  const progressPercent = (value: number) => {
    return 100 - 100 * value;
  };
</script>

<div class="flex min-h-0 flex-1 flex-col">
  {#if $navNotifications.length === 0}
    <div class="flex">
      <p class="p-4 text-zinc-800 dark:text-zinc-200">No notifications</p>
    </div>
  {:else}
    <ul class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {#each $navNotifications as notification (notification.id)}
        <li>
          <div class="flex flex-col p-2">
            <p
              class="w-full overflow-hidden text-center text-ellipsis whitespace-nowrap text-zinc-800 dark:text-zinc-200">
              {notification.note}
            </p>
            <div>
              {#if notification.failed}
                <div class="flex flex-row items-center">
                  <p class="text-red-600 dark:text-red-400">Failed</p>
                  <Button.Root
                    title="Retry"
                    aria-label="Retry {notification.note}"
                    class="material-icons mx-2 rounded-full text-zinc-800 hover:bg-zinc-400 dark:text-zinc-200"
                    onclick={() => navNotifications.retryNavNotification(notification.id)}
                    >refresh</Button.Root>
                  <Button.Root
                    title="Remove"
                    aria-label="Remove {notification.note}"
                    class="material-icons rounded-full text-zinc-800 hover:bg-zinc-400 dark:text-zinc-200"
                    onclick={() => navNotifications.removeNavNotification(notification.id)}
                    >close</Button.Root>
                </div>
              {:else if notification.completed}
                <div class="flex flex-row items-center">
                  <p class="text-zinc-800 dark:text-zinc-200">Completed</p>
                  <Button.Root
                    title="Remove"
                    aria-label="Remove {notification.note}"
                    class="material-icons mx-2 rounded-full text-zinc-800 hover:bg-zinc-400 dark:text-zinc-200"
                    onclick={() => navNotifications.removeNavNotification(notification.id)}
                    >close</Button.Root>
                </div>
              {:else}
                <Progress.Root
                  class="relative h-3.5 w-full overflow-hidden rounded-sm bg-zinc-200 shadow-sm dark:bg-zinc-900"
                  value={progressFraction(notification.loaded, notification.total)}
                  max={1}>
                  <div
                    class="h-full w-full flex-1 rounded-full bg-zinc-700 shadow-sm transition-all duration-1000 ease-in-out dark:bg-zinc-200"
                    style={`transform: translateX(-${progressPercent(progressFraction(notification.loaded, notification.total))}%)`}>
                  </div>
                </Progress.Root>
              {/if}
            </div>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</div>
