<script lang="ts">
  import { cachedArtwork } from "$lib/client/imageCache";

  interface Props {
    src: string;
    alt?: string;
    class?: string;
  }

  let { src, alt = "", class: className = "" }: Props = $props();

  // Show the raw src immediately, then swap to the cached object URL once resolved. `loading="lazy"`
  // keeps off-screen artwork (in long virtualized lists) from hitting the network until it scrolls in.
  let resolvedSrc = $state("");

  $effect(() => {
    let active = true;
    const current = src;
    resolvedSrc = current;

    cachedArtwork(current).then((url) => {
      if (active && current === src) resolvedSrc = url;
    });

    return () => {
      active = false;
    };
  });
</script>

<img class={className} src={resolvedSrc} {alt} loading="lazy" decoding="async" />
