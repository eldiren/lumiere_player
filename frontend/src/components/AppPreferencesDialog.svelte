<script lang="ts">
  import Dialog, { Title, Content } from "@smui/dialog";
  import TextField from "@smui/textfield";
  import { openPreferences } from "./AppStore";
  import IconButton from "@smui/icon-button";

  let localMediaDir = "";

  const pickLocalMediaFolder = () => {
    if (typeof window.api !== "undefined") {
      window.api.sendLocalMediaPick();
    }
  };

  if (typeof window.api !== "undefined") {
    window.api.onLocalMediaDir((data) => (localMediaDir = data));
  }
</script>

<Dialog bind:open={$openPreferences}>
  <Title>Preferences</Title>
  <Content>
    <div style="padding: 20px">
      <h2 style="visibility: hidden">Preferences Form</h2>

      <div style="display: flex;">
        <TextField label="Local Media Directory" bind:value={localMediaDir} />
        <IconButton class="material-icons" on:click={pickLocalMediaFolder}
          >folder</IconButton
        >
      </div>
    </div>
  </Content>
</Dialog>
