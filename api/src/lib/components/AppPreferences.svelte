<script lang="ts">
  import { listenBrainzToken, showAdultContent } from "$lib/stores/app.svelte";
  import { FormInput } from "$lib/components/lumiere-ui";
  import { Button, Label } from "bits-ui";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import toast from "svelte-french-toast";

  // Edited as a draft so the stored token only changes when the user saves it.
  let token = $state($listenBrainzToken);

  const saveListenBrainzToken = () => {
    listenBrainzToken.set(token.trim());
    toast.success("ListenBrainz Token saved");
  };
</script>

<div class="flex w-full flex-col gap-2 p-6">
  <div class="flex items-end gap-2">
    <FormInput class="w-full" label="ListenBrainz Token" bind:value={token} />
    <Button.Root class="h-fit" onclick={saveListenBrainzToken}>
      <i class="material-icons text-zinc-800 dark:text-zinc-200">save</i>
    </Button.Root>
  </div>
  <div class="flex items-center space-x-3 pt-2">
    <Checkbox id="show-adult" bind:checked={$showAdultContent} />
    <Label.Root class="text-zinc-800 dark:text-zinc-200" for="show-adult">
      Show adult content in search
    </Label.Root>
  </div>
  <p class="text-xs text-zinc-500">Preferences are stored in this browser only.</p>
</div>
