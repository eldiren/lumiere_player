<script lang="ts">
  import { Button, Progress, Label } from "bits-ui";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { FormInput } from "./lumiere-ui";
  import { MediaListStore, openSync } from "./AppStore.svelte";
  import type { MediaAddType } from "../interfaces/media";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import toast from "svelte-french-toast";

  let processPath = $state("");
  let raw = $state(false);
  let testRun = $state(false);
  let artist = $state("");
  // Bound to a text input, so it is kept as a string and converted on submit.
  let year = $state("");
  let addType: MediaAddType;
  let files: string[] = $state([]);
  let progress = $state(0);
  let processing = $state(false);
  let fileProcessing = $state("");

  const handleProcess = async () => {
    if (typeof window.api !== "undefined") {
      processing = true;
      const nMedia = await window.api.invokeAddMedia({
        addType,
        processPath,
        files: $state.snapshot(files),
        raw,
        artist: raw ? undefined : artist,
        year: raw || !year ? undefined : Number(year)
      });

      MediaListStore.addMedia({ media: nMedia, testRun });
      processing = false;
      progress = 0;
      toast.success(`Synced ${nMedia.length} file${nMedia.length === 1 ? "" : "s"} to DB`);
    }
  };

  if (typeof window.api !== "undefined") {
    window.api.onSyncMedia((data) => {
      openSync.set(true);
      processPath = data.processPath;
      addType = data.addType;
      files = data.files;
    });

    window.api.onAddMediaProgress((data) => {
      progress = data.progress;
      fileProcessing = data.file;
    });
  }
</script>

<Dialog.Root bind:open={$openSync}>
  <Dialog.Content class="border-0 bg-zinc-300 shadow-lg dark:bg-zinc-800">
    <Dialog.Header>
      <Dialog.Title class="text-zinc-800 dark:text-zinc-200">Sync DB</Dialog.Title>
    </Dialog.Header>
    {#if processing}
      <div class="w-[18vw] overflow-hidden">
        <p class="line-clamp-2 text-zinc-800 dark:text-zinc-200">File: {fileProcessing}</p>
        <Progress.Root value={progress} />
      </div>
    {/if}
    <div class="flex flex-col gap-2">
      <FormInput name="syncDirectory" label="Sync Directory" bind:value={processPath} />
      <p class="text-zinc-800 dark:text-zinc-200">Number of files: {files.length}</p>
      <div class="flex flex-row gap-2">
        <div class="flex items-center space-x-3">
          <Checkbox id="raw" bind:checked={raw} />
          <Label.Root class="text-zinc-800 dark:text-zinc-200" id="raw-label" for="raw"
            >Raw Process</Label.Root>
        </div>
        <div class="flex items-center space-x-3">
          <Checkbox id="raw" bind:checked={testRun} />
          <Label.Root class="text-zinc-800 dark:text-zinc-200" id="raw-label" for="raw"
            >Test Run</Label.Root>
        </div>
      </div>
      <FormInput name="artist" label="Artist" bind:value={artist} />
      <FormInput name="year" label="Year" bind:value={year} />
    </div>
    <Button.Root
      class="rounded-sm bg-zinc-500 px-4 py-1 text-black hover:bg-zinc-500/85"
      onclick={handleProcess}>Process</Button.Root>
  </Dialog.Content>
</Dialog.Root>
