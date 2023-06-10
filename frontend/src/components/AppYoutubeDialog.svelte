<script lang="ts">
  import Dialog, { Title, Content } from "@smui/dialog";
  import TextField from "@smui/textfield";
  import Button from "@smui/button";
  import { database, openYoutube } from "./AppStore";
  import FormField from "@smui/form-field";
  import Checkbox from "@smui/checkbox";
  import { getContextClient } from "@urql/svelte";
  import type { MediaInput } from "../interfaces/media";
  import IconButton from "@smui/icon-button";
  import CircularProgress from "@smui/circular-progress";

  import List, {
    Item,
    Text,
    PrimaryText,
    SecondaryText,
    Meta,
  } from "@smui/list";

  interface YtMediaProcess {
    id: string;
    item: MediaInput;
    progress: number;
  }

  let processPath = "";
  let yID = "";
  const client = getContextClient();
  let processingFetch = false;
  let isPlaylist = false;
  let nMedia: YtMediaProcess[] = [];

  const handleYoutubeFetch = async () => {
    if (typeof window.api !== "undefined") {
      processingFetch = true;
      const res: MediaInput[] = await window.api.invokeYoutubeFetch({
        processPath,
        yID,
        isPlaylist,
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
        downloadMedia: nMedia.map((m) => m.item),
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

<Dialog bind:open={$openYoutube}>
  <Title>Sync DB</Title>
  <Content>
    <div style="padding: 20px">
      <div style="display: flex; flex-direction: column;">
        <TextField label="Download Directory" bind:value={processPath} />
        <div style="display: flex; align-items: center; gap: 10px">
          <TextField label="Video or Playlist ID" bind:value={yID} />
          <FormField>
            <Checkbox bind:checked={isPlaylist} />
            <span slot="label">Playlist</span>
          </FormField>
          <div style="display: flex; gap: 10px">
            <Button
              variant="raised"
              color="primary"
              on:click={handleYoutubeFetch}
            >
              Fetch
            </Button>
            <Button variant="raised" color="primary" on:click={handleProcess}>
              Process
            </Button>
          </div>
        </div>
        {#if processingFetch}
          <CircularProgress style="height: 32px; width: 32px;" indeterminate />
        {:else}
          <List>
            {#each nMedia as media}
              <Item>
                <Text>
                  <PrimaryText>{media.item.name}</PrimaryText>
                  <SecondaryText
                    >{media.item.metadata.find((e) => e.name === "artist")
                      ?.value || ""}</SecondaryText
                  >
                </Text>
                <Meta>
                  <div style="display: flex; align-items: center">
                    {#if media.progress === 1}
                      <div class="material-icons">check</div>
                    {:else if media.progress}
                      <CircularProgress
                        style="height: 32px; width: 32px;"
                        progress={media.progress}
                      />
                    {/if}
                    <IconButton class="material-icons">info</IconButton>
                  </div>
                </Meta>
              </Item>
            {/each}
          </List>
        {/if}
      </div>
    </div>
  </Content>
</Dialog>
