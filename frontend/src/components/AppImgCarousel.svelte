<script lang="ts">
  import IconButton from "@smui/icon-button";
  import Dropzone from "svelte-file-dropzone";
  import { createArtUrlsMutation } from "../graphql";
  import { navNotifications } from "./AppStore";
  import { NavOperationType } from "../interfaces/navnotification";
  import CircularProgress from "@smui/circular-progress/src/CircularProgress.svelte";

  import {
    getContextClient,
    mutationStore,
    type OperationResultStore,
  } from "@urql/svelte";

  import {
    MediaUpdateType,
    type CreateArtUrlsMutationData,
    type CreateArtUrlsMutationVars,
    type MediaArt,
  } from "../interfaces/media";

  export let id = "";
  export let edit = false;
  export let artList: MediaArt[] = [];
  let inputFiles: FileList;
  let fileInput;

  const client = getContextClient();
  let currentIdx = 0;
  let isDragActive: boolean = false;
  let uploadList: { idx: number; fName: string }[] = [];
  let createArtUrlsResult: OperationResultStore<CreateArtUrlsMutationData>;

  const processFiles = (files: File[]) => {
    if (!files.length) return;

    files.forEach((file: File) => {
      if (file.type.startsWith("image/")) {
        const ext = file.type.split("/").slice(-1);
        const reader = new FileReader();
        reader.readAsDataURL(file);
        const artIdx = artList.length;

        const newArt = {
          fileName:
            artList.length > 0
              ? `${id}_meta${artList.length - 1}.${ext}`
              : `${id}_cover.${ext}`,
          file,
          fileData: "",
          edit: MediaUpdateType.Add,
          notificationIdx: -1,
        };

        uploadList.push({ fName: newArt.fileName, idx: artList.length });
        artList = [...artList, newArt];

        reader.onload = () =>
          (artList[artIdx].fileData = reader.result as string);
      }
    });

    createArtUrlsResult = mutationStore<
      CreateArtUrlsMutationData,
      CreateArtUrlsMutationVars
    >({
      client,
      query: createArtUrlsMutation,
      variables: {
        fileNames: uploadList.map((u) => u.fName),
      },
    });
  };

  const handleDrop = (e) => {
    if (!edit) return;

    isDragActive = false;
    processFiles(e.detail.acceptedFiles);
  };

  const processImgs = () => {
    const signedUrls: string[] = $createArtUrlsResult.data.createArtUrls;

    for (let i in uploadList) {
      navNotifications.addNavNotification({
        id: crypto.randomUUID(),
        operation: NavOperationType.Upload,
        note: `Uploading artwork ${uploadList[i].fName}`,
        file: artList[uploadList[i].idx].file,
        url: signedUrls[i],
        completed: false,
        loaded: 0,
        total: 0,
      });

      artList[uploadList[i].idx].notificationIdx = $navNotifications.length - 1;
    }
  };

  $: if (inputFiles) processFiles(Array.from(inputFiles));

  $: if (
    $createArtUrlsResult &&
    !$createArtUrlsResult.fetching &&
    $createArtUrlsResult.data
  ) {
    processImgs();
    uploadList = [];
    fileInput.value = "";
  }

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
            {#if artList[currentIdx].notificationIdx > 0 && !$navNotifications[artList[currentIdx].notificationIdx].completed}
              <CircularProgress
                style="
                height: 32px;
                width: 32px;
                grid-row: 1;
                grid-column: 1;
                z-index: 1;
                justify-self: flex-end;
                align-self: flex-end;"
                progress={$navNotifications[artList[currentIdx].notificationIdx]
                  .loaded /
                  $navNotifications[artList[currentIdx].notificationIdx].total}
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
                    currentIdx > artList.length - 1 && artList.length
                      ? artList.length - 1
                      : 0;
                }}>delete</IconButton
              >
            {/if}
          {/if}
        {/if}
      </div>
    </Dropzone>
    <IconButton
      class={currentIdx < artList.length - 1
        ? "material-icons-two-tone"
        : "material-icons"}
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
    grid-row: 1; grid-column: 1;
    width: 10vw;
    height: 10vw;
    object-fit: contain;
  }

  input[type="file"] {
    display: none;
  }
</style>
