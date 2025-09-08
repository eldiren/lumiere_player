<script lang="ts">
  import "./assets/css/app.css";
  import "material-icons/iconfont/material-icons.css";
  import AppLogin from "./components/AppLogin.svelte";
  import AppMain from "./components/AppMain.svelte";
  import AppSignUp from "./components/AppSignUp.svelte";
  import { CircularProgress } from "./components/lumiere-ui";
  import UrqlContext from "./components/UrqlContext.svelte";
  import AppMediaEditDialog from "./components/AppMediaEditDialog.svelte";
  import AppPreferencesDialog from "./components/AppPreferencesDialog.svelte";
  import AppSyncDbDialog from "./components/AppSyncDBDialog.svelte";
  import AppYoutubeDialog from "./components/AppYoutubeDialog.svelte";
  import { onMount } from "svelte";
  import { emptyUser } from "./interfaces/user";
  import { currentUser, fetchingUser, signup } from "./components/AppStore";
  import AppNotificationProvider from "./components/AppNotificationProvider.svelte";

  onMount(() => {
    const user = JSON.parse(localStorage.getItem("user") as any);
    user ? currentUser.set(user) : currentUser.set(emptyUser);
    fetchingUser.set(false);
  });
</script>

<UrqlContext>
  <AppNotificationProvider>
    <main class="h-screen overflow-hidden bg-zinc-300 dark:bg-zinc-800">
      <AppMediaEditDialog />
      <AppPreferencesDialog />
      <AppSyncDbDialog />
      <AppYoutubeDialog />
      {#if $fetchingUser}
        <div
          style=" display: flex; margin-top: 50%; justify-content: center;
        justify-items: center; "
        >
          <CircularProgress
            size={32}
            strokeWidth={4}
            color="#e4e4e7"
            bgColor="#00000000"
            indeterminate
          />
        </div>
      {:else if $signup}
        <AppSignUp />
      {:else if $currentUser._id}
        <AppMain />
      {:else}
        <AppLogin />
      {/if}
    </main>
  </AppNotificationProvider>
</UrqlContext>
