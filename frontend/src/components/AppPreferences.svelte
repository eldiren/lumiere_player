<script lang="ts">
  import { apiUrl, mediaDir, storageUrl, listenBrainzToken, remoteAddress } from "./AppStore.svelte";
  import { FormInput } from "./lumiere-ui";
  import { Button } from "bits-ui";
  import toast from "svelte-french-toast";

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
  
  const saveListenBrainzToken = async () => {
    if (typeof window.api !== "undefined") window.api.invokeSaveListenBrainzToken($listenBrainzToken);

    localStorage.setItem("listenBrainzToken", $listenBrainzToken);
    toast.success("ListenBrainz Token saved");
  };

  const copyRemoteAddress = async () => {
    await navigator.clipboard.writeText($remoteAddress);
    toast.success("Remote address copied");
  };
</script>

<div class="flex w-full flex-col gap-2 p-6">
  <div class="flex items-end gap-2">
    <FormInput class="w-full" label="Local Media Directory" bind:value={$mediaDir} />
    <Button.Root class="h-fit" onclick={pickLocalMediaFolder}>
      <i class="material-icons text-zinc-800 dark:text-zinc-200">folder</i>
    </Button.Root>
  </div>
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
  <div class="flex items-end gap-2">
    <FormInput class="w-full" label="ListenBrainz Token" bind:value={$listenBrainzToken} />
    <Button.Root class="h-fit" onclick={saveListenBrainzToken}>
      <i class="material-icons text-zinc-800 dark:text-zinc-200">save</i>
    </Button.Root>
  </div>
  {#if $remoteAddress}
    <div class="flex items-end gap-2">
      <FormInput class="w-full" label="Remote Play Address" value={$remoteAddress} disabled />
      <Button.Root class="h-fit" onclick={copyRemoteAddress}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200">content_copy</i>
      </Button.Root>
    </div>
  {/if}
</div>
