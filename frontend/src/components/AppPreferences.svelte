<script lang="ts">
  import {
    apiUrl,
    mediaDir,
    storageUrl,
    listenBrainzToken,
    remoteAddress,
    updateYtDlp,
    installFfmpeg,
    ytDlpStatus
  } from "./AppStore.svelte";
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
    if (typeof window.api !== "undefined")
      window.api.invokeSaveListenBrainzToken($listenBrainzToken);

    localStorage.setItem("listenBrainzToken", $listenBrainzToken);
    toast.success("ListenBrainz Token saved");
  };

  let checkingYtDlp = $state(false);

  const checkYtDlp = async () => {
    if (typeof window.api === "undefined") return;

    checkingYtDlp = true;
    const status = await window.api.invokeYtDlpCheck();
    ytDlpStatus.set(status);
    checkingYtDlp = false;

    if (!status.updateAvailable && status.version) toast.success("yt-dlp is up to date");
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
  {#if typeof window.api !== "undefined"}
    <div class="flex items-end gap-2">
      <FormInput
        class="w-full"
        label="yt-dlp"
        value={$ytDlpStatus.state === "installing"
          ? `Downloading… ${Math.round($ytDlpStatus.progress * 100)}%`
          : $ytDlpStatus.version
            ? `${$ytDlpStatus.version}${$ytDlpStatus.updateAvailable ? ` (${$ytDlpStatus.latest} available)` : ""}`
            : $ytDlpStatus.error || "Not installed"}
        disabled />
      <Button.Root
        class="h-fit"
        title="Check for updates"
        disabled={checkingYtDlp || $ytDlpStatus.state === "installing"}
        onclick={checkYtDlp}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200">refresh</i>
      </Button.Root>
      {#if $ytDlpStatus.updateAvailable || $ytDlpStatus.state === "error" || $ytDlpStatus.state === "missing"}
        <Button.Root
          class="h-fit"
          title={$ytDlpStatus.version ? "Update yt-dlp" : "Install yt-dlp"}
          disabled={$ytDlpStatus.state === "installing"}
          onclick={updateYtDlp}>
          <i class="material-icons text-zinc-800 dark:text-zinc-200">system_update_alt</i>
        </Button.Root>
      {/if}
    </div>
  {/if}
  {#if typeof window.api !== "undefined"}
    <div class="flex items-end gap-2">
      <FormInput
        class="w-full"
        label="ffmpeg"
        value={$ytDlpStatus.ffmpegState === "installing"
          ? `Downloading… ${Math.round($ytDlpStatus.ffmpegProgress * 100)}%`
          : $ytDlpStatus.ffmpeg
            ? $ytDlpStatus.ffmpegSource === "system"
              ? "Using the system ffmpeg"
              : "Installed by Lumiere Player"
            : $ytDlpStatus.ffmpegError || "Not installed"}
        disabled />
      {#if !$ytDlpStatus.ffmpeg && $ytDlpStatus.ffmpegState !== "installing"}
        <Button.Root class="h-fit" title="Install ffmpeg" onclick={installFfmpeg}>
          <i class="material-icons text-zinc-800 dark:text-zinc-200">system_update_alt</i>
        </Button.Root>
      {/if}
    </div>
  {/if}
  {#if $remoteAddress}
    <div class="flex items-end gap-2">
      <FormInput class="w-full" label="Remote Play Address" value={$remoteAddress} disabled />
      <Button.Root class="h-fit" onclick={copyRemoteAddress}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200">content_copy</i>
      </Button.Root>
    </div>
  {/if}
</div>
