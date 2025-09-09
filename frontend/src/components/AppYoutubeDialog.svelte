<script lang="ts">
  import { Button, Label } from "bits-ui";
  import { FormInput, CircularProgress } from "./lumiere-ui";
  import { database, openYoutube } from "./AppStore.svelte";
  import { getContextClient } from "@urql/svelte";
  import type { MediaInput } from "../interfaces/media";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import DialogHeader from "$lib/components/ui/dialog/dialog-header.svelte";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";

  interface YtMediaProcess {
    id: string;
    item: MediaInput;
    progress: number;
  }

  const client = getContextClient();

  let processPath = $state("");
  let yID = $state("");
  let processingFetch = $state(false);
  let isPlaylist = $state(false);
  let nMedia: YtMediaProcess[] = $state([]);

  const handleYoutubeFetch = async () => {
    if (typeof window.api !== "undefined") {
      processingFetch = true;
      const res: MediaInput[] = await window.api.invokeYoutubeFetch({
        processPath,
        yID,
        isPlaylist
      });

      nMedia = res.map((r) => {
        const youtubeID = r.metadata.find((m) => m.name === "youtubeID")?.value;

        return { id: youtubeID, item: r, progress: 0 };
      });
      processingFetch = false;
    }
  };

  const handleProcess = async () => {
    if (typeof window.api !== "undefined") {
      const media: MediaInput[] = await window.api.invokeYoutubeFetch({
        processPath,
        yID,
        isPlaylist,
        downloadMedia: nMedia.map((m) => m.item)
      });

      database.addMedia(client, { media });
      yID = "";
    }
  };

  if (typeof window.api !== "undefined") {
    window.api.onYoutubeEntry((pPath) => {
      openYoutube.set(true);
      processPath = pPath;
    });

    window.api.onYoutubeProgress((data) => {
      const mIdx = nMedia.findIndex((m) => m.id === data.vID);

      if (mIdx > -1) {
        nMedia[mIdx].progress = data.progress;
      }
    });
  }
</script>

<Dialog.Root bind:open={$openYoutube}>
  <Dialog.Content class="border-0 bg-zinc-300 shadow-lg dark:bg-zinc-800">
    <DialogHeader>
      <Dialog.Title class="text-zinc-800 dark:text-zinc-200">Download Youtube</Dialog.Title>
    </DialogHeader>
    <div class="flex flex-col">
      <FormInput name="downloadDir" label="Download Directory" bind:value={processPath} />
      <div class="flex items-center gap-2.5">
        <FormInput name="videoPlaylistID" label="Video or Playlist ID" bind:value={yID} />
        <div class="flex items-center space-x-3">
          <Checkbox id="isPlaylist" aria-labelledby="isPlaylist-label" bind:checked={isPlaylist} />
          <Label.Root
            class="text-zinc-800 dark:text-zinc-200"
            id="isPlaylist-label"
            for="isPlaylist">Playlist</Label.Root
          >
        </div>
        <div class="flex gap-2.5">
          <Button.Root
            class="rounded-sm bg-zinc-400 px-4 py-1 text-black hover:bg-zinc-400/85"
            onclick={handleYoutubeFetch}>Fetch</Button.Root
          >
          <Button.Root
            class="rounded-sm bg-zinc-400 px-4 py-1 text-black hover:bg-zinc-400/85"
            onclick={handleProcess}>Process</Button.Root
          >
        </div>
        {#if processingFetch}
          <CircularProgress
            size={32}
            strokeWidth={4}
            color="#e4e4e7"
            bgColor="#00000000"
            indeterminate
          />
        {:else}
          <ul>
            {#each nMedia as media}
              <li>
                <div class="flex flex-col">
                  <p class="text-zinc-800 dark:text-zinc-200">{media.item.name}</p>
                  <p class="text-xs text-zinc-400">
                    {media.item.metadata.find((e) => e.name === "artist")?.value || ""}
                  </p>
                </div>
                <div id="Meta">
                  <div class="flex items-center">
                    {#if media.progress === 1}
                      <div class="material-icons">check</div>
                    {:else if media.progress}
                      <CircularProgress
                        size={32}
                        strokeWidth={4}
                        color="#e4e4e7"
                        bgColor="#00000000"
                        progress={media.progress}
                      />
                    {/if}
                    <Button.Root
                      ><i class="material-icons text-zinc-800 dark:text-zinc-200">info</i
                      ></Button.Root
                    >
                  </div>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </div>
  </Dialog.Content>
</Dialog.Root>
