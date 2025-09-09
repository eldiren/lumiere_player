<script lang="ts">
  import { apiUrl, openPreferences, storageUrl } from "./AppStore.svelte";
  import { FormInput } from "./lumiere-ui";
  import { Button } from "bits-ui";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import toast, { Toaster } from "svelte-french-toast";

  let localApiUrl = $state("");
  let localStorageUrl = $state("");
  let localMediaDir = $state("");

  const pickLocalMediaFolder = async () => {
    if (typeof window.api !== "undefined") {
      localMediaDir = await window.api.invokeLocalMediaPick();
    }
  };

  if (typeof window.api !== "undefined")
    window.api.onPreferences((data) => {
      openPreferences.set(true);
      localMediaDir = data.mediaDir;
      localApiUrl = data.apiUrl;
      localStorageUrl = data.storageUrl;
    });

  const saveApiUrl = async () => {
    if (typeof window.api !== "undefined") {
      window.api.invokeSaveApiUrl(localApiUrl);
    }

    $apiUrl = localApiUrl;
    localStorage.setItem("apiUrl", localApiUrl);
    toast.success("API URL saved");
  };

  const saveStorageUrl = async () => {
    if (typeof window.api !== "undefined") {
      window.api.invokeSaveStorageUrl(localStorageUrl);
    }

    $storageUrl = localStorageUrl;
    localStorage.setItem("storageUrl", localStorageUrl);
    toast.success("Storage URL saved");
  };
</script>

<Toaster />
<Dialog.Root bind:open={$openPreferences}>
  <Dialog.Content class="border-0 bg-zinc-300 p-6 shadow-lg sm:max-w-96 md:w-full dark:bg-zinc-800">
    <Dialog.Header>
      <Dialog.Title class="pb-2 text-xl text-zinc-800 dark:text-zinc-200">Preferences</Dialog.Title>
    </Dialog.Header>
    <div class="flex w-full flex-col gap-2">
      <div class="flex items-end gap-2">
        <FormInput class="w-full" label="Local Media Directory" bind:value={localMediaDir} />
        <Button.Root class="h-fit" onclick={pickLocalMediaFolder}>
          <i class="material-icons text-zinc-800 dark:text-zinc-200">folder</i>
        </Button.Root>
      </div>
      <div class="flex items-end gap-2">
        <FormInput class="w-full" label="API Url" bind:value={localApiUrl} />
        <Button.Root class="h-fit" onclick={saveApiUrl}>
          <i class="material-icons text-zinc-800 dark:text-zinc-200">save</i>
        </Button.Root>
      </div>
      <div class="flex items-end gap-2">
        <FormInput class="w-full" label="Storage Url" bind:value={localStorageUrl} />
        <Button.Root class="h-fit" onclick={saveStorageUrl}>
          <i class="material-icons text-zinc-800 dark:text-zinc-200">save</i>
        </Button.Root>
      </div>
    </div>
  </Dialog.Content>
</Dialog.Root>
