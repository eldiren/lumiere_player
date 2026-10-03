<script lang="ts">
  import { Button } from "bits-ui";
  import { untrack } from "svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { CircularProgress, FormInput } from "$lib/components/lumiere-ui";
  import { fetchGraphQL } from "$lib/client/fetchGraphQL";
  import { findArtworkQuery, fetchArtworkQuery } from "$lib/client/graphql";

  import type {
    ArtworkCandidate,
    FindArtworkQueryData,
    FindArtworkQueryVars,
    FetchArtworkQueryData,
    FetchArtworkQueryVars
  } from "$lib/interfaces/media";

  interface Props {
    open?: boolean;
    album: string;
    artist?: string;
    // Receives the chosen artwork, already re-encoded (WebP where the browser supports it).
    onpick: (file: File) => void;
  }

  let { open = $bindable(false), album, artist = "", onpick }: Props = $props();

  const SOURCE_LABELS: { [index: string]: string } = {
    itunes: "Apple Music",
    deezer: "Deezer",
    musicbrainz: "Cover Art Archive"
  };

  let searchAlbum = $state("");
  let searchArtist = $state("");
  let results: ArtworkCandidate[] = $state([]);
  let selected: ArtworkCandidate | null = $state(null);
  let searching = $state(false);
  let saving = $state(false);
  let error = $state("");

  const search = () => {
    if (!searchAlbum.trim() || searching) return;

    searching = true;
    error = "";
    selected = null;

    fetchGraphQL<FindArtworkQueryData, FindArtworkQueryVars>(findArtworkQuery, {
      album: searchAlbum,
      artist: searchArtist || undefined
    })
      .then((res) => {
        results = res?.findArtwork ?? [];
        if (!results.length) error = "No artwork found.";
      })
      .catch(() => {
        results = [];
        error = "Artwork search failed.";
      })
      .finally(() => {
        searching = false;
      });
  };

  // Draw the image to a canvas and export it; browsers without a WebP encoder hand back
  // PNG instead, so fall back to JPEG explicitly to keep the file small.
  const toWebp = (dataUrl: string): Promise<Blob> =>
    new Promise((resolve, reject) => {
      const img = new Image();

      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext("2d")?.drawImage(img, 0, 0);

        canvas.toBlob(
          (blob) => {
            if (blob?.type === "image/webp") return resolve(blob);

            canvas.toBlob(
              (jpeg) => (jpeg ? resolve(jpeg) : reject(new Error("Encoding failed"))),
              "image/jpeg",
              0.9
            );
          },
          "image/webp",
          0.9
        );
      };
      img.onerror = () => reject(new Error("Image failed to load"));
      img.src = dataUrl;
    });

  const confirm = () => {
    if (!selected || saving) return;

    saving = true;
    error = "";

    fetchGraphQL<FetchArtworkQueryData, FetchArtworkQueryVars>(fetchArtworkQuery, {
      url: selected.url
    })
      .then((res) => toWebp(res.fetchArtwork))
      .then((blob) => {
        const ext = blob.type.split("/").slice(-1)[0];
        onpick(new File([blob], `cover.${ext}`, { type: blob.type }));
        open = false;
      })
      .catch(() => {
        error = "Couldn't download that artwork.";
      })
      .finally(() => {
        saving = false;
      });
  };

  $effect(() => {
    if (open) {
      untrack(() => {
        searchAlbum = album;
        searchArtist = artist;
        results = [];
        search();
      });
    }
  });
</script>

<Dialog.Root bind:open>
  <Dialog.Content
    class="grid h-5/6 max-w-3xl grid-cols-1 border-0 bg-zinc-300 shadow-lg sm:max-w-3xl dark:bg-zinc-800"
    style="grid-template-rows: auto auto 1fr auto">
    <Dialog.Header>
      <Dialog.Title class="py-2.5 text-xl font-bold text-zinc-800 dark:text-zinc-200"
        >Find artwork online</Dialog.Title>
    </Dialog.Header>
    <div class="flex flex-row items-center gap-2">
      <FormInput
        class="w-1/2"
        name="artworkAlbum"
        label="Album"
        bind:value={searchAlbum}
        onconfirm={search} />
      <FormInput
        class="w-1/2"
        name="artworkArtist"
        label="Artist"
        bind:value={searchArtist}
        onconfirm={search} />
      <Button.Root
        class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
        disabled={searching}
        onclick={search}>
        <i class="material-icons text-zinc-800 dark:text-zinc-200">search</i>
      </Button.Root>
    </div>
    <section class="overflow-y-auto">
      {#if searching}
        <div class="flex h-full items-center justify-center">
          <CircularProgress
            size={40}
            strokeWidth={4}
            color="#e4e4e7"
            bgColor="#00000000"
            indeterminate />
        </div>
      {:else}
        {#if error}
          <p class="p-2 text-sm text-zinc-600 dark:text-zinc-400">{error}</p>
        {/if}
        <div class="grid grid-cols-2 gap-3 p-1 sm:grid-cols-3 md:grid-cols-4">
          {#each results as r (r.url)}
            <button
              type="button"
              class="flex flex-col gap-1 rounded-sm p-1.5 text-left hover:bg-zinc-400/40 {selected?.url ===
              r.url
                ? 'bg-zinc-400/60 ring-2 ring-zinc-800 dark:ring-zinc-200'
                : ''}"
              onclick={() => (selected = r)}
              ondblclick={() => {
                selected = r;
                confirm();
              }}>
              <img
                src={r.thumbnail}
                alt={r.title}
                loading="lazy"
                class="aspect-square w-full bg-[#212125] object-contain" />
              <p class="truncate text-xs text-zinc-800 dark:text-zinc-200">{r.title}</p>
              <p class="truncate text-xs text-zinc-600 dark:text-zinc-400">{r.artist}</p>
              <p class="text-[10px] text-zinc-500">
                {SOURCE_LABELS[r.source] ?? r.source}{r.size ? ` · ${r.size}px` : ""}
              </p>
            </button>
          {/each}
        </div>
      {/if}
    </section>
    <Dialog.Footer class="w-full">
      {#if saving}
        <CircularProgress
          size={32}
          strokeWidth={4}
          color="#e4e4e7"
          bgColor="#00000000"
          class="p-2"
          indeterminate />
      {/if}
      <Button.Root
        class="rounded-sm bg-zinc-400 px-4 py-1 text-black hover:bg-zinc-400/85 disabled:opacity-50"
        disabled={!selected || saving}
        onclick={confirm}>
        Use artwork
      </Button.Root>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
