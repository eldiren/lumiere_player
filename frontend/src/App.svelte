<script lang="ts">
  import Paper from "@smui/paper";
  import CircularProgress from "@smui/circular-progress";
  import AppLogin from "./components/AppLogin.svelte";
  import AppMain from "./components/AppMain.svelte";
  import AppSignUp from "./components/AppSignUp.svelte";
  import UrqlContext from "./components/UrqlContext.svelte";
  import AppMediaEditDialog from "./components/AppMediaEditDialog.svelte";
  import AppPreferencesDialog from "./components/AppPreferencesDialog.svelte";
  import AppSyncDbDialog from "./components/AppSyncDBDialog.svelte";
  import { onMount } from "svelte";
  import { emptyUser } from "./interfaces/user";
  import "material-icons/iconfont/material-icons.css";
  import AppYoutubeDialog from "./components/AppYoutubeDialog.svelte";
  
  import {
    currentUser,
    fetchingUser,
    signup,
    forgot,
  } from "./components/AppStore";


  onMount(() => {
    const user = JSON.parse(localStorage.getItem("user") as any);
    user ? currentUser.set(user) : currentUser.set(emptyUser);
    fetchingUser.set(false);
  });
</script>

<UrqlContext>
  <Paper
    variant="unelevated"
    style="height: 100vh; overflow: hidden; padding: 0px"
  >
    <AppMediaEditDialog />
    <AppPreferencesDialog />
    <AppSyncDbDialog />
    <AppYoutubeDialog />
    {#if $fetchingUser}
      <div
        style=" display: flex; margin-top: 50%; justify-content: center;
        justify-items: center; "
      >
        <CircularProgress style="height: 32px; width: 32px;" indeterminate />
      </div>
    {:else if $signup}
      <AppSignUp />
    {:else if $currentUser._id}
      <AppMain />
    {:else}
      <AppLogin />
    {/if}
  </Paper>
</UrqlContext>
