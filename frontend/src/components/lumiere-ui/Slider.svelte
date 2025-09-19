<script lang="ts">
  import { Progress, Tooltip } from "bits-ui";

  interface Props {
    min?: number;
    max?: number;
    value?: number;
    height?: number;
    ticks?: boolean;
    tickData?: { note: string; time: number }[];
    onclick?: (val: number) => void;
  }

  let {
    min = 0,
    max = 1,
    value = $bindable(0),
    height = 6,
    ticks = false,
    tickData,
    onclick
  }: Props = $props();

  let sliderEl: HTMLInputElement | undefined = $state();
  let dragging = false;

  const getPosition = (time: number) => {
    return `${(time / max) * 100}%`;
  };

  const progressPercent = (value: number) => {
    return 100 - 100 * value;
  };

  $effect(() => {
    if (sliderEl) {
      const progress = (value / Number(sliderEl.max)) * 100;
      sliderEl.style.background = `linear-gradient(to right, #9E9E9E ${progress}%, #3f3f42 ${progress}%)`;
    }
  });
</script>

<div class="relative w-full">
  <Progress.Root
    class="relative w-full overflow-hidden rounded-sm bg-zinc-200 shadow-sm dark:bg-zinc-700"
    style="height: {height}px"
    {value}
    {min}
    {max}
    onclick={(e) => {
      const target = e.currentTarget as HTMLElement;
      const rect = target.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const ratio = Math.min(Math.max(clickX / rect.width, 0), 1);

      onclick && onclick(min + ratio * (max - min));
    }}
    onpointerdown={(e) => {
      dragging = true;
    }}
    onpointermove={(e) => {
      if (dragging) {
        const target = e.currentTarget as HTMLElement;
        const rect = target.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const ratio = Math.min(Math.max(clickX / rect.width, 0), 1);

        onclick && onclick(min + ratio * (max - min));
      }
    }}
    onpointerup={(e) => {
      dragging = false;
    }}>
    <div
      class="h-full w-full flex-1 rounded-full bg-zinc-700 shadow-sm transition-all duration-75 ease-in-out dark:bg-zinc-400"
      style={`transform: translateX(-${progressPercent(value / max)}%)`}>
    </div>
  </Progress.Root>

  {#if ticks && tickData}
    {#each tickData as tick}
      <Tooltip.Root>
        <Tooltip.Trigger
          class="absolute top-0 h-full w-1 bg-zinc-100"
          style="left: {getPosition(tick.time)}"
          onclick={() => onclick && onclick(tick.time)}>
        </Tooltip.Trigger>
        <Tooltip.Content side="top" class="max-w-xs rounded bg-black/70 p-2 text-xs text-white">
          {tick.note}
        </Tooltip.Content>
      </Tooltip.Root>
    {/each}
  {/if}
</div>
