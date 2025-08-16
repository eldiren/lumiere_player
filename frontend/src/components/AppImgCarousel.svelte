<script lang="ts">
  import IconButton from "@smui/icon-button";
  import Dropzone from "svelte-file-dropzone";
  import { createArtUrlsMutation } from "../graphql";
  import { editMedia, navNotifications } from "./AppStore";
  import { NavOperationType } from "../interfaces/navnotification";
  import CircularProgress from "@smui/circular-progress";
  import { getContextClient } from "@urql/svelte";
  import { on } from "../utils/eventBus.js";

  import {
    type CreateArtUrlsMutationData,
    type CreateArtUrlsMutationVars,
    type MediaArt
  } from "../interfaces/media";

  export let id = "";
  export let edit = false;
  export let artList: MediaArt[] = [];
  let inputFiles: FileList;
  let fileInput;
  let loadingArt = [];

  const client = getContextClient();
  let currentIdx = 0;
  let isDragActive: boolean = false;

  on("uploadComplete", ({ notificationId }) => {
    loadingArt = loadingArt.filter((id) => id !== notificationId);
  });

  const processFiles = (files: File[]) => {
    let pFiles: { fName: string; file: any }[] = [];

    if (!files.length) return;

    files.forEach((file: File, idx) => {
      if (file.type.startsWith("image/")) {
        const ext = file.type.split("/").slice(-1);

        pFiles.push({
          fName:
            artList.length + idx > 1
              ? `${id}_meta${artList.length + idx - 1}.${ext}`
              : `${id}_cover.${ext}`,
          file
        });
      }
    });

    client
      .mutation<CreateArtUrlsMutationData, CreateArtUrlsMutationVars>(createArtUrlsMutation, {
        fileNames: pFiles.map((f) => f.fName)
      })
      .toPromise()
      .then((res) => {
        if (res.data) {
          res.data.createArtUrls.forEach((url, idx) => {
            const id = crypto.randomUUID();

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
                artList: [
                  ...artList.map((a) => {
                    let fName = a.fileName.split("/artwork/").slice(-1)[0];
                    return `/artwork/${fName}`;
                  }),
                  `/artwork/queue/${pFiles[idx].fName}`
                ],
                update: "artwork"
              }
            });

            loadingArt = [...loadingArt, id];
          });
        }
      });
  };

  const handleDrop = (e) => {
    if (!edit) return;

    isDragActive = false;
    processFiles(e.detail.acceptedFiles);
  };

  $: if (inputFiles) processFiles(Array.from(inputFiles));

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
</script>

<div style="display: flex;">
  <div class="drop">
    <IconButton
      class={currentIdx - 1 < 0 ? "material-icons" : "material-icons-two-tone"}
      on:click={goToPrevious}>navigate_before</IconButton
    >
    <Dropzone
      containerStyles={`
  align-items: flex-start;
  border: none;
  background-color: var(--mdc-theme-surface, #212125);
  color: var(--mdc-theme-text-primary-on-background, white);
  ${isDragActive && "background-color: rgba(150,0,0,.2)"}`}
      on:drop={handleDrop}
      on:dragover={() => (isDragActive = true)}
      on:dragleave={() => (isDragActive = false)}
      noClick
    >
      <div class="carousel">
        {#if artList[currentIdx]}
          <img
            src={artList[currentIdx].file
              ? artList[currentIdx].fileData
              : artList[currentIdx].fileName}
            alt="Image {currentIdx + 1}"
            class="carousel-image"
          />
          {#if edit}
            {#if loadingArt.length}
              <CircularProgress
                style="
                height: 32px;
                width: 32px;
                grid-row: 1;
                grid-column: 1;
                z-index: 1;
                justify-self: flex-end;
                align-self: flex-end;"
                indeterminate
              />
            {:else}
              <IconButton
                class="material-icons"
                style="
                grid-row: 1;
                grid-column: 1;
                z-index: 1;
                justify-self: flex-end;
                align-self: flex-end;"
                on:click={() => {
                  artList.splice(currentIdx, 1);
                  artList = artList;
                  currentIdx =
                    currentIdx > artList.length - 1 && artList.length ? artList.length - 1 : 0;
                }}>delete</IconButton
              >
            {/if}
          {/if}
        {/if}
      </div>
    </Dropzone>
    <IconButton
      class={currentIdx < artList.length - 1 ? "material-icons-two-tone" : "material-icons"}
      on:click={goToNext}>navigate_next</IconButton
    >
  </div>
  {#if edit}
    <label class="material-icons" style="align-self: flex-end;">
      add_photo_alternate
      <input type="file" bind:this={fileInput} bind:files={inputFiles} />
    </label>
  {/if}
</div>

<style>
  .drop {
    display: flex;
    align-items: center;
  }
  .carousel {
    display: grid;
    justify-content: center;
    align-items: center;
    width: 10vw;
    height: 10vw;
    overflow: hidden;
    border: 1px solid #bbb;
  }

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
