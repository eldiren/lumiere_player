<script lang="ts">
  import Dialog, { Title, Content } from "@smui/dialog";
  import TextField from "@smui/textfield";
  import { apiUrl, openPreferences } from "./AppStore";
  import IconButton from "@smui/icon-button";

  let localMediaDir = "";
  let localApiUrl = "";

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
    });

  const saveApiUrl = async () => {
    if (typeof window.api !== "undefined") {
      await window.api.invokeSaveApiUrl(localApiUrl);
    }

    $apiUrl = localApiUrl;
    localStorage.setItem("apiUrl", localApiUrl);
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
      </div>
    </div>
  </Content>
</Dialog>
