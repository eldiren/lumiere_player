<script lang="ts">
  import Dialog, { Title, Content } from "@smui/dialog";
  import TextField from "@smui/textfield";
  import { apiUrl, openPreferences } from "./AppStore";
  import IconButton from "@smui/icon-button";

  let localMediaDir = "";

  const pickLocalMediaFolder = async () => {
    if (typeof window.api !== "undefined") {
      localMediaDir = await window.api.invokeLocalMediaPick();
    }
  };

  if (typeof window.api !== "undefined")
    window.api.onPreferences((data) => {
      openPreferences.set(true);
      localMediaDir = data;
    });

  $: localStorage.setItem("apiUrl", $apiUrl);
</script>

<Dialog bind:open={$openPreferences}>
  <Title>Preferences</Title>
  <Content>
    <div style="padding: 20px">
      <h2 style="visibility: hidden">Preferences Form</h2>

      <div style="display: flex;">
        <TextField label="Local Media Directory" bind:value={localMediaDir} />
        <TextField label="API Url" bind:value={$apiUrl} />
        <IconButton class="material-icons" on:click={pickLocalMediaFolder}
          >folder</IconButton
        >
      </div>
    </div>
  </Content>
</Dialog>
