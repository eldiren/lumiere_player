<script lang="ts">
  import { Button } from "bits-ui";
  import { createArtUrlsMutation } from "$lib/client/graphql";
  import { editMedia, navNotifications } from "$lib/stores/app.svelte";
  import { NavOperationType } from "$lib/interfaces/navnotification";
  import { CircularProgress } from "$lib/components/lumiere-ui";
  import { on } from "$lib/client/eventBus.js";
  import { onDestroy } from "svelte";
  import { fetchGraphQL } from "$lib/client/fetchGraphQL";

  import {
    type CreateArtUrlsMutationData,
    type CreateArtUrlsMutationVars,
    type MediaArt
  } from "$lib/interfaces/media";

  interface Props {
    id?: string;
    edit?: boolean;
    artList?: MediaArt[];
  }

  let loadingArt: string[] = $state([]);
  let { id = "", edit = false, artList = $bindable([]) }: Props = $props();
  let currentIdx = $state(0);
  let isDragActive: boolean = $state(false);

  const unsubscribe = on("uploadComplete", ({ notificationId }) => {
    loadingArt = loadingArt.filter((id) => id !== notificationId);
  });

  // `asCover` uploads a single image under the `_cover` key and puts it first, replacing
  // whatever cover the list had, instead of appending it as extra artwork.
  const processFiles = (files: File[], asCover = false) => {
    if (!files.length) return;

    let pFiles: { fName: string; file: any }[] = [];

    (asCover ? files.slice(0, 1) : files).forEach((file: File, idx) => {
      if (file.type.startsWith("image/")) {
        const ext = file.type.split("/").slice(-1);
        // Only the very first image claims the `_cover` key; anything added on top of an
        // existing image gets its own `_meta` key, otherwise it would overwrite the cover.
        const position = asCover ? 0 : artList.length + idx;

        pFiles.push({
          fName: position >= 1 ? `${id}_meta${position - 1}.${ext}` : `${id}_cover.${ext}`,
          file
        });
      }
    });

    if (!pFiles.length) return;

    fetchGraphQL<CreateArtUrlsMutationData, CreateArtUrlsMutationVars>(createArtUrlsMutation, {
      fileNames: pFiles.map((f) => f.fName)
    }).then((res) => {
      if (res) {
        // Each notification carries the artwork list as it will stand once that upload
        // lands, so a batch doesn't have earlier files dropped by the last one to finish.
        const pending = artList
          .map((a) => {
            let fName = a.fileName.split("/artwork/").slice(-1)[0];
            return `/artwork/${fName}`;
          })
          .filter((a) => !asCover || !a.includes(`${id}_cover.`));

        res.createArtUrls.forEach((url, idx) => {
          const id = crypto.randomUUID();

          if (asCover) pending.unshift(`/artwork/queue/${pFiles[idx].fName}`);
          else pending.push(`/artwork/queue/${pFiles[idx].fName}`);

          navNotifications.addNavNotification({
            id,
            operation: NavOperationType.Upload,
            note: `Uploading artwork ${pFiles[idx].fName}`,
            file: pFiles[idx].file,
            url,
            completed: false,
            loaded: 0,
            total: 0,
            failed: false,
            extraInfo: {
              id: $editMedia.map((m) => m._id),
              artList: [...pending],
              update: "artwork"
            }
          });

          loadingArt = [...loadingArt, id];
        });
      }
    });
  };

  export const setCover = (file: File) => processFiles([file], true);

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    if (!edit || !e.dataTransfer) return;

    isDragActive = false;

    processFiles(Array.from(e.dataTransfer.files));
  };

  const goToPrevious = () => {
    if (currentIdx > 0) {
      currentIdx--;
    }
  };

  const goToNext = () => {
    if (currentIdx < artList.length - 1) {
      currentIdx++;
    }
  };

  onDestroy(unsubscribe);
</script>

<section class="flex">
  <div class="flex items-center">
    {#if artList.length > 1}
      <Button.Root onclick={goToPrevious}>
        <i
          class="text-zinc-800 hover:text-gray-50 hover:shadow-2xl hover:shadow-amber-200 dark:text-zinc-200 {currentIdx -
            1 <
          0
            ? 'material-icons'
            : 'material-icons-two-tone'}">navigate_before</i>
      </Button.Root>
    {/if}
    <div
      role="presentation"
      class="color-white items-start bg-[#212125] {isDragActive && 'bg-[rgba(150,0,0,.2)]'}"
      ondrop={handleDrop}
      ondragover={(e) => {
        e.preventDefault();
        isDragActive = true;
      }}
      ondragleave={() => (isDragActive = false)}>
      <div
        class="grid h-[10vw] w-[10vw] items-center justify-center overflow-hidden border-[1px] border-zinc-400">
        {#if artList[currentIdx]}
          <img
            src={artList[currentIdx].file
              ? artList[currentIdx].fileData
              : artList[currentIdx].fileName}
            alt="Image {currentIdx + 1}"
            class="carousel-image" />
          {#if edit}
            {#if loadingArt.length}
              <CircularProgress
                size={32}
                strokeWidth={4}
                color="#e4e4e7"
                bgColor="#00000000"
                class="z-10 self-end justify-self-end p-2"
                style="grid-row: 1; grid-column: 1;"
                indeterminate />
            {:else}
              <Button.Root
                class="z-10 flex h-8 w-8 items-center justify-center self-end justify-self-end rounded-full p-2 hover:text-zinc-400"
                style="grid-row: 1; grid-column: 1;"
                onclick={() => {
                  artList.splice(currentIdx, 1);
                  artList = artList;
                  currentIdx =
                    currentIdx > artList.length - 1 && artList.length ? artList.length - 1 : 0;
                }}><i class="material-icons text-zinc-200">delete</i></Button.Root>
            {/if}
          {/if}
        {/if}
      </div>
    </div>
    {#if artList.length > 1}
      <Button.Root onclick={goToNext}
        ><i
          class="text-zinc-800 hover:text-gray-50 hover:shadow-2xl hover:shadow-amber-200 dark:text-zinc-200 {currentIdx <
          artList.length - 1
            ? 'material-icons-two-tone'
            : 'material-icons'}">navigate_next</i
        ></Button.Root>
    {/if}
  </div>
  {#if edit}
    <label
      class="material-icons self-end rounded-full p-2 text-zinc-800 hover:bg-zinc-400 dark:text-zinc-200">
      add_photo_alternate
      <input
        type="file"
        multiple
        onchange={(e) => {
          if (e.currentTarget.files instanceof FileList) {
            const newFiles = Array.from(e.currentTarget.files);

            processFiles(newFiles);
          }
        }} />
    </label>
  {/if}
</section>

<style>
  .carousel-image {
    grid-row: 1;
    grid-column: 1;
    width: 10vw;
    height: 10vw;
    object-fit: contain;
  }

  input[type="file"] {
    display: none;
  }
</style>
