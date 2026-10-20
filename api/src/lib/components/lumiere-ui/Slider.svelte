<script lang="ts">
  import { untrack } from "svelte";

  /** Stills for the hover preview card (see `$lib/client/scrubPreview.svelte`). */
  interface Preview {
    readonly url: string | null;
    readonly aspect: number;
    readonly available: boolean;
    request(time: number): void;
  }

  interface Props {
    min?: number;
    max?: number;
    value?: number;
    height?: number;
    ticks?: boolean;
    tickData?: { note: string; time: number }[];
    /** When provided, a hover preview tooltip shows the formatted scrub time. */
    format?: (val: number) => string;
    /** When provided (and `format` is), the tooltip becomes a card with a still of the spot. */
    preview?: Preview;
    onclick?: (val: number) => void;
  }

  let {
    min = 0,
    max = 1,
    value = $bindable(0),
    height = 6,
    ticks = false,
    tickData,
    format,
    preview,
    onclick
  }: Props = $props();

  const TOOLTIP_W = 192;
  const PREVIEW_W = 240;
  const PREVIEW_MAX_H = 160;
  // The closest a tooltip or card comes to either end of the bar.
  const EDGE_PAD = 8;
  const CARET = 6;

  let trackEl: HTMLDivElement | undefined = $state();
  let trackWidth = $state(0);
  let dragging = $state(false);
  let hovering = $state(false);
  let hoverRatio = $state(0);

  const range = $derived(max - min || 1);
  const barHeight = $derived(hovering || dragging ? height + 2 : height);

  // Split the track into chapter segments at each bookmark time. Always yields
  // at least one segment spanning the whole track (so the volume slider, which
  // has no bookmarks, just renders a single bar).
  const segments = $derived.by(() => {
    const bounds = [min, max];
    if (ticks && tickData) {
      for (const t of tickData) {
        if (t.time > min && t.time < max) bounds.push(t.time);
      }
    }
    bounds.sort((a, b) => a - b);

    const segs: { start: number; end: number; note?: string }[] = [];
    for (let i = 0; i < bounds.length - 1; i++) {
      const start = bounds[i];
      const end = bounds[i + 1];
      if (end <= start) continue;
      segs.push({ start, end, note: tickData?.find((t) => t.time === start)?.note });
    }
    return segs;
  });

  const ratioFromEvent = (e: PointerEvent) => {
    if (!trackEl) return 0;
    const rect = trackEl.getBoundingClientRect();
    return Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
  };

  // Played/hover fill within a single segment, clamped to its own range.
  const fillPct = (start: number, end: number, val: number) =>
    Math.min(Math.max((val - start) / (end - start || 1), 0), 1) * 100;

  const valueRatio = $derived(Math.min(Math.max((value - min) / range, 0), 1));
  const hoverTime = $derived(min + hoverRatio * range);
  const hoverNote = $derived(
    ticks && tickData
      ? segments.find((s) => hoverTime >= s.start && hoverTime <= s.end)?.note
      : undefined
  );

  const showTip = $derived((hovering || dragging) && !!format);
  const showCard = $derived(showTip && !!preview?.available);

  // Centred on the pointer, but kept on the bar.
  const tipLeft = (width: number) => {
    const pointer = hoverRatio * trackWidth;
    return trackWidth >= width + EDGE_PAD * 2
      ? Math.min(Math.max(pointer - width / 2, EDGE_PAD), trackWidth - width - EDGE_PAD)
      : (trackWidth - width) / 2;
  };
  const cardLeft = $derived(tipLeft(PREVIEW_W));
  const caretLeft = $derived(
    Math.min(Math.max(hoverRatio * trackWidth - cardLeft, CARET + 4), PREVIEW_W - CARET - 4)
  );
  const cardHeight = $derived(Math.min(PREVIEW_W / (preview?.aspect || 16 / 9), PREVIEW_MAX_H));

  $effect(() => {
    if (!showTip || !preview) return;
    const time = hoverTime;
    untrack(() => preview.request(time));
  });
</script>

<div class="relative w-full select-none" bind:clientWidth={trackWidth}>
  {#if showCard && format}
    <!-- The still (black until one arrives) with the time inside it, the chapter note under
         it, and a caret pointing down at the hovered spot. -->
    <div
      class="pointer-events-none absolute bottom-full z-10"
      style="left: {cardLeft}px; width: {PREVIEW_W}px">
      <div class="overflow-hidden rounded-md border-2 border-white/90 bg-black">
        <div class="relative w-full" style="height: {cardHeight}px">
          {#if preview?.url}
            <img src={preview.url} alt="" class="h-full w-full object-contain" />
          {/if}
          <div class="absolute inset-x-0 bottom-2 flex justify-center">
            <div class="rounded bg-black/70 px-1.5 py-0.5 text-[13px] text-white">
              {format(hoverTime)}
            </div>
          </div>
        </div>
        {#if hoverNote}
          <div class="line-clamp-2 px-1.5 py-1 text-center text-[11px] wrap-break-word text-white">
            {hoverNote}
          </div>
        {/if}
      </div>
      <div
        class="h-0 w-0 border-x-transparent border-t-white/90"
        style="margin-left: {caretLeft -
          CARET}px; border-left-width: {CARET}px; border-right-width: {CARET}px; border-top-width: {CARET}px">
      </div>
    </div>
  {:else if showTip && format}
    <div
      class="pointer-events-none absolute bottom-full z-10 mb-2 rounded bg-black/80 px-1.5 py-1 text-center text-[11px] text-white"
      style="left: {tipLeft(TOOLTIP_W)}px; width: {TOOLTIP_W}px">
      <div>{format(hoverTime)}</div>
      {#if hoverNote}
        <div class="mt-0.5 line-clamp-7 wrap-break-word">{hoverNote}</div>
      {/if}
    </div>
  {/if}

  <!-- The whole row is the hit area; segments are the visible bars. Pointer
       capture keeps drags glued to this element even when the cursor leaves
       it, so a release anywhere reliably ends the drag (no "sticky" scrub). -->
  <div
    bind:this={trackEl}
    class="group/slider relative flex w-full cursor-pointer touch-none items-center gap-0.75"
    style="height: {Math.max(height + 10, 16)}px"
    role="slider"
    aria-valuemin={min}
    aria-valuemax={max}
    aria-valuenow={value}
    tabindex="0"
    onpointerdown={(e) => {
      e.preventDefault();
      trackEl?.setPointerCapture(e.pointerId);
      dragging = true;
      hoverRatio = ratioFromEvent(e);
      onclick?.(min + hoverRatio * range);
    }}
    onpointermove={(e) => {
      hoverRatio = ratioFromEvent(e);
      if (dragging) onclick?.(min + hoverRatio * range);
    }}
    onpointerup={(e) => {
      if (!dragging) return;
      dragging = false;
      trackEl?.releasePointerCapture(e.pointerId);
    }}
    onpointercancel={() => (dragging = false)}
    onpointerenter={() => (hovering = true)}
    onpointerleave={() => (hovering = false)}>
    {#each segments as seg}
      <div
        class="relative overflow-hidden rounded-full bg-zinc-300 transition-[height] duration-100 dark:bg-zinc-600"
        style="flex: {seg.end - seg.start} 1 0; height: {barHeight}px">
        {#if hovering || dragging}
          <div
            class="absolute inset-y-0 left-0 bg-zinc-400/70 dark:bg-zinc-800/40"
            style="width: {fillPct(seg.start, seg.end, hoverTime)}%">
          </div>
        {/if}
        <div
          class="absolute inset-y-0 left-0 bg-zinc-700 dark:bg-zinc-200"
          style="width: {fillPct(seg.start, seg.end, value)}%">
        </div>
      </div>
    {/each}

    <!-- Playhead knob, shown on hover/scrub like a video scrubber. -->
    <div
      class="pointer-events-none absolute top-1/2 z-1 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-zinc-700 opacity-0 shadow transition-opacity group-hover/slider:opacity-100 dark:bg-zinc-100"
      class:opacity-100={dragging}
      style="left: {valueRatio * 100}%">
    </div>
  </div>
</div>
