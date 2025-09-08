<script lang="ts">
  import { Button, Progress } from "bits-ui";
  import { navNotifications } from "./AppStore";
</script>

<ul>
  {#each $navNotifications as notification (notification.id)}
    <li>
      <div class="flex flex-col p-2">
        <p
          class="w-[30vw] overflow-hidden whitespace-nowrap text-center text-zinc-800 dark:text-zinc-200"
        >
          {notification.note}
        </p>
        <div>
          {#if notification.completed}
            <div class="flex flex-row">
              <p class="text-zinc-800 dark:text-zinc-200">Completed</p>
              <Button.Root
                class="material-icons mx-2 rounded-full text-zinc-800 hover:bg-zinc-400 dark:text-zinc-200"
                on:click={() => navNotifications.removeNavNotification(notification.id)}
                >close</Button.Root
              >
            </div>
          {:else}
            <Progress.Root value={notification.loaded / notification.total} />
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
