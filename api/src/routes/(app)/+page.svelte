<script lang="ts">
  import AppMain from "$lib/components/AppMain.svelte";
  import { currentUser } from "$lib/stores/app.svelte";
</script>

<svelte:head>
  <title>Lumiere Player</title>
</svelte:head>

<!-- Signed-out visitors are sent to /login by the (app) layout. -->
{#if $currentUser._id}
  <AppMain />
{/if}
