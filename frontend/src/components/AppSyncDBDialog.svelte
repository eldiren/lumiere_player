<script lang="ts">
  import Dialog, { Title, Content } from "@smui/dialog";
  import TextField from "@smui/textfield";
  import Button from "@smui/button";
  import { database, openSync } from "./AppStore";
  import FormField from "@smui/form-field";
  import Checkbox from "@smui/checkbox";
  import type { MediaAddType } from "../interfaces/media";
  import { getContextClient } from "@urql/svelte";
  import LinearProgress from "@smui/linear-progress";

  let processPath = "";
  let raw = false;
  let artist = "";
  let year = 0;
  let addType: MediaAddType;
  let files: string[] = [];
  const client = getContextClient();
  let progress = 0;
  let processing = false;
  let fileProcessing = "";

  const handleProcess = async () => {
    if (typeof window.api !== "undefined") {
      processing = true;
      const nMedia = await window.api.invokeAddMedia({
        addType,
        processPath,
        files,
        raw,
        artist: raw ? undefined : artist,
        year: raw ? undefined : year,
      });

      database.addMedia(client, { media: nMedia });
      processing = false;
      progress = 0;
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

<Dialog bind:open={$openSync}>
  <Title>Sync DB</Title>
  <Content>
    <div style="padding: 20px">
      {#if processing}
        <div style="overflow: hidden; width: 18vw">
          <p style="line-clamp: 2;">File: {fileProcessing}</p>
          <LinearProgress {progress} />
        </div>
      {/if}
      <div style="display: flex; flex-direction: column;">
        <TextField label="Sync Directory" bind:value={processPath} />
        <p>Number of files: {files.length}</p>
        <FormField>
          <Checkbox bind:checked={raw} />
          <span slot="label">Raw Process</span>
        </FormField>
        <TextField label="Artist" bind:value={artist} />
        <TextField label="Year" bind:value={year} />
      </div>
      <Button variant="raised" color="primary" on:click={handleProcess}>
        Process
      </Button>
    </div>
  </Content>
</Dialog>
