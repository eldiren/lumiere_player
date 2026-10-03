<script lang="ts">
  import { openPreferences } from "$lib/stores/app.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import AppPreferences from "$lib/components/AppPreferences.svelte";
</script>

<Dialog.Root bind:open={$openPreferences}>
  <Dialog.Content class="border-0 bg-zinc-300 shadow-lg sm:max-w-96 md:w-full dark:bg-zinc-800">
    <Dialog.Header>
      <Dialog.Title class="pb-2 text-xl text-zinc-800 dark:text-zinc-200">Preferences</Dialog.Title>
    </Dialog.Header>
    <AppPreferences />
  </Dialog.Content>
</Dialog.Root>
