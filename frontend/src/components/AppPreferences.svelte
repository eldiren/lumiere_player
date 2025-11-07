<script lang="ts">
  import { apiUrl, mediaDir, storageUrl } from "./AppStore.svelte";
  import { FormInput } from "./lumiere-ui";
  import { Button } from "bits-ui";
  import toast, { Toaster } from "svelte-french-toast";
  import { Capacitor } from "@capacitor/core";

  const pickLocalMediaFolder = async () => {
    if (typeof window.api !== "undefined") {
      const mDir = await window.api.invokeLocalMediaPick();
      mediaDir.set(mDir);
    }
  };

  const saveApiUrl = async () => {
    if (typeof window.api !== "undefined") window.api.invokeSaveApiUrl($apiUrl);

    localStorage.setItem("apiUrl", $apiUrl);
    toast.success("API URL saved");
  };

  const saveStorageUrl = async () => {
    if (typeof window.api !== "undefined") window.api.invokeSaveStorageUrl($storageUrl);

    localStorage.setItem("storageUrl", $storageUrl);
    toast.success("Storage URL saved");
  };
</script>

<Toaster />

<div class="flex w-full flex-col gap-2 p-6">
  {#if Capacitor.getPlatform() === "web"}
    <div class="flex items-end gap-2">
      <FormInput class="w-full" label="Local Media Directory" bind:value={$mediaDir} />
      <Button.Root class="h-fit" onclick={pickLocalMediaFolder}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200">folder</i>
      </Button.Root>
    </div>
  {/if}
  <div class="flex items-end gap-2">
    <FormInput class="w-full" label="API Url" bind:value={$apiUrl} />
    <Button.Root class="h-fit" onclick={saveApiUrl}>
      <i class="material-icons text-zinc-800 dark:text-zinc-200">save</i>
    </Button.Root>
  </div>
  <div class="flex items-end gap-2">
    <FormInput class="w-full" label="Storage Url" bind:value={$storageUrl} />
    <Button.Root class="h-fit" onclick={saveStorageUrl}>
      <i class="material-icons text-zinc-800 dark:text-zinc-200">save</i>
    </Button.Root>
  </div>
</div>
