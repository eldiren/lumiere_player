<script lang="ts">
  import Dialog, { Title, Content } from "@smui/dialog";
  import TextField from "@smui/textfield";
  import { apiUrl, openPreferences, storageUrl } from "./AppStore";
  import IconButton from "@smui/icon-button";

  let localMediaDir = "";
  let localApiUrl = "";
  let localStorageUrl = "";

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
  };

  const saveStorageUrl = async () => {
    if (typeof window.api !== "undefined") {
      window.api.invokeSaveStorageUrl(localStorageUrl);
    }

    $storageUrl = localStorageUrl;
    localStorage.setItem("storageUrl", localStorageUrl);
  };
</script>

<Dialog bind:open={$openPreferences}>
  <Title>Preferences</Title>
  <Content>
    <div class="p-5">
      <h2 class="hidden">Preferences Form</h2>

      <div class="flex flex-col gap-2">
        <div>
          <TextField label="Local Media Directory" bind:value={localMediaDir} />
          <IconButton class="material-icons" on:click={pickLocalMediaFolder}>folder</IconButton>
        </div>
        <div>
          <TextField label="API Url" bind:value={localApiUrl} />
          <IconButton class="material-icons" on:click={saveApiUrl}>save</IconButton>
        </div>
        <div>
          <TextField label="Storage Url" bind:value={localStorageUrl} />
          <IconButton class="material-icons" on:click={saveStorageUrl}>save</IconButton>
        </div>
      </div>
    </div>
  </Content>
</Dialog>
