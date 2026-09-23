<script lang="ts">
  import { Button } from "bits-ui";
  import toast, { type Toast } from "svelte-french-toast";
  import { updateYtDlp } from "./AppStore.svelte";

  interface Props {
    toast: Toast;
    version: string;
    latest: string;
  }

  let { toast: self, version, latest }: Props = $props();

  const update = () => {
    toast.dismiss(self.id);
    void updateYtDlp();
  };
</script>

<div class="flex items-center gap-3">
  <div class="flex flex-col">
    <p class="font-medium">yt-dlp update available</p>
    <p class="text-xs opacity-70">{version} → {latest}</p>
  </div>
  <Button.Root
    class="rounded-md bg-indigo-500 px-3 py-1 text-sm text-white hover:bg-indigo-500/85"
    onclick={update}>Update</Button.Root>
  <Button.Root class="text-sm opacity-70 hover:opacity-100" onclick={() => toast.dismiss(self.id)}
    >Later</Button.Root>
</div>
