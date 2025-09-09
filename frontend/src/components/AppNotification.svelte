<script lang="ts">
  import { Button, Progress } from "bits-ui";
  import { navNotifications } from "./AppStore.svelte";

  const progressPercent = (value: number) => {
    return 100 - 100 * value;
  };
</script>

<ul>
  {#each $navNotifications as notification (notification.id)}
    <li>
      <div class="flex flex-col p-2">
        <p
          class="w-full overflow-hidden text-ellipsis whitespace-nowrap text-center text-zinc-800 dark:text-zinc-200"
        >
          {notification.note}
        </p>
        <div>
          {#if notification.completed}
            <div class="flex flex-row">
              <p class="text-zinc-800 dark:text-zinc-200">Completed</p>
              <Button.Root
                class="material-icons mx-2 rounded-full text-zinc-800 hover:bg-zinc-400 dark:text-zinc-200"
                onclick={() => navNotifications.removeNavNotification(notification.id)}
                >close</Button.Root
              >
            </div>
          {:else}
            <Progress.Root
              class="relative h-3.5 w-full overflow-hidden rounded-sm bg-zinc-200 shadow-sm dark:bg-zinc-900"
              value={notification.loaded / notification.total}
              max={1}
            >
              <div
                class="h-full w-full flex-1 rounded-full bg-zinc-700 shadow-sm transition-all duration-1000 ease-in-out dark:bg-zinc-200"
                style={`transform: translateX(-${progressPercent(notification.loaded / notification.total)}%)`}
              ></div>
            </Progress.Root>
          {/if}
        </div>
      </div>
    </li>
  {/each}
</ul>
{#if $navNotifications.length === 0}
  <div class="flex">
    <p class="p-4 text-zinc-800 dark:text-zinc-200">No notifications</p>
  </div>
{/if}
