<script lang="ts">
  import { CircularProgress, FormInput, Tags } from "$lib/components/lumiere-ui";
  import AppSelect from "$lib/components/AppSelect.svelte";
  import { Button, Separator, Label } from "bits-ui";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Role } from "$lib/interfaces/user";
  import AppImgCarousel from "$lib/components/AppImgCarousel.svelte";
  import AppArtworkSearchDialog from "$lib/components/AppArtworkSearchDialog.svelte";
  import { onDestroy, untrack } from "svelte";
  import { fetchGraphQL } from "$lib/client/fetchGraphQL";
  import {
    getMediaQuery,
    createSubtitleUrlsMutation,
    fetchArtworkQuery
  } from "$lib/client/graphql";
  import { NavOperationType } from "$lib/interfaces/navnotification";
  import { on } from "$lib/client/eventBus.js";
  import {
    SUBTITLE_FALLBACK_LANG,
    subtitleFileName,
    subtitleLangFromUri
  } from "$lib/client/subtitle";

  import {
    currentUser,
    usersList,
    editMedia,
    collections,
    openInfo,
    navNotifications,
    MediaListStore
  } from "$lib/stores/app.svelte";

  import {
    type MediaUpdateInput,
    MediaUpdateType,
    CollectionPositionType,
    MediaType,
    type MediaArt,
    type GetMediaQueryData,
    type GetMediaQueryVars,
    type FetchArtworkQueryData,
    type FetchArtworkQueryVars,
    type CreateSubtitleUrlsMutationData,
    type CreateSubtitleUrlsMutationVars
  } from "$lib/interfaces/media";

  const frozenMeta = ["location", "playDate", "playCount", "size", "totalTime", "kind"];

  let formValues: { [index: string]: MediaUpdateInput } = $state({});
  let artList: MediaArt[] = $state([]);
  let collectionSelect = $state("");
  let collectionPosition = $state("0");
  let newMetadataName = $state("");
  let newMetadataType = $state("text");
  let userSelect = $state("");
  let recursive = $state(false);
  let newPermissions: string[] = $state([]);
  let grabbingArt = $state(false);
  let findingArt = $state(false);
  let grabbingThumbnail = $state(false);
  let carousel: ReturnType<typeof AppImgCarousel> | undefined = $state();
  let subtitleLang = $state(SUBTITLE_FALLBACK_LANG);
  let uploadingSubtitle = $state("");

  const albumParent = $derived(
    $editMedia[0]?.parents?.find((p) => p.parent.mediaType === MediaType.Album) ?? null
  );

  const handleGrabAlbumArt = () => {
    if (!albumParent || grabbingArt) return;

    grabbingArt = true;

    fetchGraphQL<GetMediaQueryData, GetMediaQueryVars>(getMediaQuery, {
      mediaID: albumParent.parent._id
    })
      .then((res) => {
        const cover = res?.getMedia?.artwork?.[0];

        if (cover) {
          artList = [
            ...artList,
            {
              fileName: cover,
              file: null,
              fileData: "",
              edit: MediaUpdateType.Unchanged
            }
          ];
        }
      })
      .finally(() => {
        grabbingArt = false;
      });
  };

  // Albums search by their own name; a track that belongs to no album searches by the
  // album it is tagged with, or failing that its own name.
  const findArtAlbum = $derived.by(() => {
    const media = $editMedia[0];

    if (media?.mediaType === MediaType.Album) return media.name;

    if (media?.mediaType === MediaType.AudioTrack && !albumParent)
      return String(formValues["album"]?.value ?? "") || media.name;

    return null;
  });

  // A video's ID, as opposed to the playlist ID an album made from a YouTube playlist
  // carries.
  const youtubeVideoID = $derived.by(() => {
    const id = String($editMedia[0]?.metadata?.find((m) => m.name === "youtubeID")?.value ?? "");

    return /^[\w-]{11}$/.test(id) ? id : null;
  });

  // Not every video has the largest thumbnail, so fall through the sizes. The API fetches
  // the image for us, as it does for the artwork search.
  const handleGrabThumbnail = async () => {
    if (!youtubeVideoID || grabbingThumbnail) return;

    grabbingThumbnail = true;

    try {
      for (const size of ["maxresdefault", "sddefault", "hqdefault"]) {
        const res = await fetchGraphQL<FetchArtworkQueryData, FetchArtworkQueryVars>(
          fetchArtworkQuery,
          { url: `https://i.ytimg.com/vi/${youtubeVideoID}/${size}.jpg` }
        ).catch(() => null);

        if (!res?.fetchArtwork) continue;

        const blob = await (await fetch(res.fetchArtwork)).blob();
        const ext = blob.type.split("/").slice(-1)[0];

        carousel?.setCover(new File([blob], `cover.${ext}`, { type: blob.type }));
        break;
      }
    } finally {
      grabbingThumbnail = false;
    }
  };

  // The media points at a subtitle through its `subtitle` metadata field; the file
  // name carries the language, which is what the player labels the track with.
  const subtitleFile = $derived(subtitleFileName($editMedia[0]?.name ?? "", subtitleLang));

  const currentSubtitle = $derived(
    String(formValues["subtitle"]?.value ?? "")
      .split("/")
      .pop()
  );

  const handleSubtitleUpload = (file: File | undefined) => {
    if (!file || !subtitleLang.trim() || uploadingSubtitle) return;

    const fName = subtitleFile;

    fetchGraphQL<CreateSubtitleUrlsMutationData, CreateSubtitleUrlsMutationVars>(
      createSubtitleUrlsMutation,
      { fileNames: [fName] }
    ).then((res) => {
      const url = res?.createSubtitleUrls[0];

      if (!url) return;

      const id = crypto.randomUUID();

      navNotifications.addNavNotification({
        id,
        operation: NavOperationType.Upload,
        note: `Uploading subtitle ${fName}`,
        // The URL is signed for text/vtt, but a picked .vtt usually reports an empty
        // type — send it under the signed name and type or the PUT fails to verify.
        file: new File([file], fName, { type: "text/vtt" }),
        url,
        completed: false,
        loaded: 0,
        total: 0,
        failed: false,
        // The notification provider writes the `subtitle` metadata once the upload
        // lands; the path is bucket-relative and the API prefixes it on read.
        extraInfo: {
          id: $editMedia.map((m) => m._id),
          update: "subtitle",
          subtitle: `/subtitles/${fName}`
        }
      });

      uploadingSubtitle = id;
    });
  };

  const unsubscribe = on("uploadComplete", ({ notificationId }) => {
    if (notificationId === uploadingSubtitle) uploadingSubtitle = "";
  });

  onDestroy(unsubscribe);

  $effect(() => {
    if ($editMedia.length && $editMedia[0]._id) {
      untrack(() => {
        artList = $editMedia[0].artwork.map((a) => ({
          fileName: a,
          file: null,
          fileData: "",
          edit: MediaUpdateType.Unchanged
        }));

        formValues = {};

        formValues["tags"] = {
          name: "tags",
          value: $editMedia[0].tags,
          edit: MediaUpdateType.Unchanged
        };

        formValues["name"] = {
          name: "name",
          value: $editMedia[0].name,
          edit: MediaUpdateType.Unchanged
        };

        formValues["description"] = {
          name: "description",
          value: $editMedia[0].description,
          edit: MediaUpdateType.Unchanged
        };

        for (let idx = 0; idx < $editMedia[0].metadata.length; idx++) {
          const m = $editMedia[0].metadata[idx];
          formValues[m.name] = {
            name: m.name,
            value: m.value,
            edit: MediaUpdateType.Unchanged
          };
        }

        // Show the language of the subtitle already on the media, so replacing it
        // keeps the same one unless it is deliberately changed.
        const subs = formValues["subtitle"]?.value;
        subtitleLang = subs ? subtitleLangFromUri(String(subs)) : SUBTITLE_FALLBACK_LANG;
      });
    }
  });

  $effect(() => {
    MediaListStore.getUsers();
    MediaListStore.getCollections();
  });

  const handleSetPermissions = () => {
    MediaListStore.setPermissions({
      principleID: userSelect,
      mediaID: $editMedia.map((m) => m._id),
      recursive: recursive,
      roles: newPermissions.map((p) => {
        switch (p) {
          case "admin":
            return Role.ADMIN;
          case "edit":
            return Role.EDIT;
          case "read":
            return Role.READ;
          default:
            return Role.READ;
        }
      })
    });
  };

  const metadataTypes = [
    { value: "text", label: "Text" },
    { value: "list", label: "List" },
    { value: "toggle", label: "Toggle" }
  ];

  // The type comes from the selector, or from a shortcut prefix on the name:
  // "@" for a list, "?" for a toggle.
  const handleInputAdd = () => {
    let nemName = newMetadataName.trim();
    let type = newMetadataType;

    if (nemName.charAt(0) === "@") {
      type = "list";
      nemName = nemName.substring(1);
    } else if (nemName.charAt(0) === "?") {
      type = "toggle";
      nemName = nemName.substring(1);
    }

    if (nemName && !formValues[nemName]) {
      formValues[nemName] = {
        name: nemName,
        value: type === "list" ? [] : type === "toggle" ? false : "",
        edit: MediaUpdateType.Add
      };
    }

    newMetadataName = "";
  };

  const handleInputChange = (name: string) => {
    if (!(formValues[name].edit === MediaUpdateType.Add))
      formValues[name].edit = MediaUpdateType.Edit;
  };

  const handleInputDelete = (name: string) => {
    const dataIdx = $editMedia[0].metadata.findIndex((m) => m.name === name);

    if (dataIdx === -1) {
      const nValues = formValues;
      delete nValues[name];
      formValues = nValues;
    } else {
      formValues[name].edit =
        formValues[name].edit === MediaUpdateType.Delete
          ? MediaUpdateType.Edit
          : MediaUpdateType.Delete;
    }
  };

  const handleCollectionAdd = () => {
    MediaListStore.addCollection({
      collectionID: collectionSelect,
      mediaID: $editMedia.map((m) => m._id),
      position: Number(collectionPosition)
    });
  };

  const handleCollectionDelete = (id: string) => {
    MediaListStore.deleteCollection({
      mediaID: $editMedia.map((m) => m._id),
      collectionID: id
    });
  };

  const editSubmit = (e: MouseEvent) => {
    e.stopPropagation();
    const updates = Object.entries(formValues)
      .map((m) => m[1])
      .filter((m) => m.edit !== MediaUpdateType.Unchanged);

    if (artList.length !== $editMedia[0].artwork.length) {
      updates.push({
        name: "artwork",
        edit: MediaUpdateType.Edit,
        value: artList.reduce((acc, cval) => {
          if (cval.edit === MediaUpdateType.Unchanged) {
            let fName = cval.fileName.split("/artwork/").slice(-1)[0];
            acc.push(`/artwork/${fName}`);
          }

          return acc;
        }, [] as string[])
      });
    }

    MediaListStore.updateMedia({
      mediaID: $editMedia.map((m) => m._id),
      updates
    });
  };

  $effect(() => {
    if (!$openInfo) formValues = {};
  });
</script>

<Dialog.Root bind:open={$openInfo}>
  <Dialog.Content
    class="grid h-11/12 grid-cols-1 border-0 bg-zinc-300 shadow-lg dark:bg-zinc-800"
    style="grid-template-rows: auto 4fr auto">
    {#if $editMedia.length && $editMedia[0]._id}
      <Dialog.Header>
        <Dialog.Title class="py-2.5 text-xl font-bold text-zinc-800 dark:text-zinc-200"
          >Editing {$editMedia[0].name}</Dialog.Title>
      </Dialog.Header>
      <section class="flex flex-1 flex-col overflow-y-scroll">
        <div class="marginContainer">
          <h5 class="text-xs text-zinc-400">Collections</h5>
          {#if $editMedia[0].parents.length > 0}
            {#each $editMedia[0].parents as p}
              {#if p.parent.mediaType !== MediaType.Album}
                <div class="flex flex-row items-center">
                  <p class="text-zinc-800 dark:text-zinc-200">{p.parent.name}</p>
                  <Button.Root
                    class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
                    onclick={() => handleCollectionDelete(p.parent._id)}>
                    <i class="material-icons text-zinc-800 dark:text-zinc-200"> delete </i>
                  </Button.Root>
                </div>
              {/if}
            {/each}
          {:else}
            <p class="text-zinc-800 dark:text-zinc-200">Not in a Collection</p>
          {/if}
        </div>
        <Separator.Root class="my-4 border-b-2 border-zinc-600" />
        <div class="marginContainer">
          <h5 class="py-2 text-xs text-zinc-400">Add to Collection</h5>
          <div class="flex flex-row items-center gap-2">
            <AppSelect
              class="w-4/6"
              label="Collection"
              items={$collections.map((c) => ({ value: c._id, label: c.name }))}
              bind:value={collectionSelect} />
            <AppSelect
              class="w-2/6"
              bind:value={collectionPosition}
              label="Position"
              items={[
                { value: CollectionPositionType.Front.toString(), label: "Front" },
                { value: CollectionPositionType.Back.toString(), label: "Back" }
              ]} />
            <Button.Root
              class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
              onclick={handleCollectionAdd}>
              <i class="material-icons text-zinc-800 dark:text-zinc-200"> add </i>
            </Button.Root>
          </div>
        </div>
        {#if $currentUser.isAdmin}
          <Separator.Root class="my-4 border-b-2 border-zinc-600" />
          <div class="marginContainer">
            <h5 class="py-2 text-xs text-zinc-400">Add User Permissions</h5>
            <div class="flex flex-col">
              <div class="flex flex-row items-center">
                <AppSelect
                  label="User"
                  items={$usersList.data.map((u) => ({ value: u._id, label: u.username }))}
                  bind:value={userSelect} />
              </div>
              <div class="flex flex-row items-center">
                <div class="flex w-1/2 flex-col">
                  <p class="text-xs text-zinc-400">Permissions</p>
                  <Tags
                    onTags={(tags) => {
                      newPermissions = tags;
                    }}
                    addKeys={[9, 13]}
                    maxTags={5}
                    splitWith={","}
                    onlyUnique={true}
                    removeKeys={[8, 46]}
                    placeholder={"Add permissions"}
                    name="permissions"
                    id="permissions"
                    allowBlur={true}
                    minChars={3}
                    onlyAutocomplete
                    autoComplete={["read", "write", "admin"]} />
                </div>
                <div>
                  <div class="flex items-center space-x-3">
                    <Checkbox id="recursive" bind:checked={recursive} />
                    <Label.Root
                      class="text-zinc-800 dark:text-zinc-200"
                      id="recursive-label"
                      for="recursive">Recursive</Label.Root>
                  </div>
                  <Button.Root
                    class="m-2.5 rounded-sm bg-zinc-400 px-4 py-1 text-black hover:bg-zinc-400/85"
                    onclick={handleSetPermissions}>
                    Set Permissions
                  </Button.Root>
                </div>
              </div>
            </div>
          </div>
        {/if}
        <Separator.Root class="my-4 border-b-2 border-zinc-600" />
        <div class="m-2 flex flex-row items-center gap-4">
          <h5 class="text-xs text-zinc-400">Artwork</h5>
          <AppImgCarousel bind:this={carousel} bind:artList id={$editMedia[0]._id} edit />
          {#if albumParent && artList.length === 0}
            <Button.Root
              class="flex items-center gap-1 self-end rounded-sm bg-zinc-400 px-3 py-1 text-black hover:bg-zinc-400/85 disabled:opacity-50"
              disabled={grabbingArt}
              onclick={handleGrabAlbumArt}>
              <i class="material-icons text-base">album</i>
              Use album artwork
            </Button.Root>
          {/if}
          {#if youtubeVideoID && artList.length === 0}
            <Button.Root
              class="flex items-center gap-1 self-end rounded-sm bg-zinc-400 px-3 py-1 text-black hover:bg-zinc-400/85 disabled:opacity-50"
              disabled={grabbingThumbnail}
              onclick={handleGrabThumbnail}>
              <i class="material-icons text-base">smart_display</i>
              Get thumbnail from YouTube
            </Button.Root>
          {/if}
          {#if findArtAlbum !== null}
            <Button.Root
              class="flex items-center gap-1 self-end rounded-sm bg-zinc-400 px-3 py-1 text-black hover:bg-zinc-400/85"
              onclick={() => (findingArt = true)}>
              <i class="material-icons text-base">image_search</i>
              Find artwork online
            </Button.Root>
            <AppArtworkSearchDialog
              bind:open={findingArt}
              album={findArtAlbum}
              artist={String(formValues["artist"]?.value ?? "")}
              onpick={(file) => carousel?.setCover(file)} />
          {/if}
        </div>
        {#if $editMedia[0].mediaType === MediaType.VideoTrack}
          <Separator.Root class="my-4 border-b-2 border-zinc-600" />
          <div class="marginContainer">
            <h5 class="text-xs text-zinc-400">Subtitle</h5>
            {#if formValues["subtitle"]}
              <div class="flex flex-row items-center">
                <p
                  class="truncate text-zinc-800 dark:text-zinc-200 {formValues['subtitle'].edit ===
                  MediaUpdateType.Delete
                    ? 'line-through'
                    : 'no-underline'}">
                  {currentSubtitle}
                </p>
                <Button.Root
                  class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
                  onclick={() => handleInputDelete("subtitle")}>
                  <i class="material-icons text-zinc-800 dark:text-zinc-200">
                    {formValues["subtitle"].edit === MediaUpdateType.Delete
                      ? "restore_from_trash"
                      : "delete"}
                  </i>
                </Button.Root>
              </div>
            {:else}
              <p class="text-zinc-800 dark:text-zinc-200">No subtitle</p>
            {/if}
            <div class="flex flex-row items-center gap-2">
              <FormInput
                class="w-24"
                name="subtitleLang"
                label="Language"
                bind:value={subtitleLang} />
              <p class="truncate text-xs text-zinc-400">{subtitleFile}</p>
              {#if uploadingSubtitle}
                <CircularProgress
                  size={32}
                  strokeWidth={4}
                  color="#e4e4e7"
                  bgColor="#00000000"
                  class="ml-auto p-2"
                  indeterminate />
              {:else}
                <label
                  class="material-icons ml-auto cursor-pointer rounded-full p-2 text-zinc-800 hover:bg-zinc-400 dark:text-zinc-200">
                  subtitles
                  <input
                    type="file"
                    accept=".vtt,text/vtt"
                    onchange={(e) => {
                      handleSubtitleUpload(e.currentTarget.files?.[0]);
                      e.currentTarget.value = "";
                    }} />
                </label>
              {/if}
            </div>
          </div>
        {/if}
        <Separator.Root class="my-4 border-b-2 border-zinc-600" />
        <div class="flex flex-row items-center gap-1.5">
          <h5 class="text-xs text-zinc-400">Metadata</h5>
          <FormInput
            name="newField"
            label="New Field"
            bind:value={newMetadataName}
            onconfirm={handleInputAdd} />
          <AppSelect class="w-28" label="Type" items={metadataTypes} bind:value={newMetadataType} />
          <Button.Root
            class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
            onclick={handleInputAdd}>
            <i class="material-icons text-zinc-800 dark:text-zinc-200">add</i>
          </Button.Root>
        </div>
        <div class="flex flex-col gap-4 p-2.5">
          {#each Object.entries(formValues) as m}
            <div class="flex flex-row items-center gap-1.5">
              {#if Array.isArray(m[1].value)}
                <p class="metaName">
                  {m[1].name}
                </p>
                <Tags
                  bind:tags={m[1].value}
                  onTags={(tags) => {
                    formValues[m[1].name].value = tags;
                    handleInputChange(m[1].name);
                  }}
                  addKeys={[9, 13]}
                  splitWith={","}
                  onlyUnique={true}
                  removeKeys={[8, 46]}
                  placeholder="Add {m[1].name}"
                  name={m[1].name}
                  id={m[1].name}
                  allowBlur={true}
                  minChars={3}
                  allowPaste={true} />
              {:else if typeof m[1].value === "boolean"}
                <div class="flex w-full items-center space-x-3">
                  <Checkbox
                    id="meta-{m[1].name}"
                    bind:checked={m[1].value}
                    onCheckedChange={() => handleInputChange(m[1].name)}
                    disabled={frozenMeta.includes(m[1].name)} />
                  <Label.Root
                    class="text-zinc-800 dark:text-zinc-200 {m[1].edit === MediaUpdateType.Delete
                      ? 'line-through'
                      : 'no-underline'}"
                    for="meta-{m[1].name}">{m[1].name}</Label.Root>
                </div>
              {:else if m[1].name === "description"}
                <FormInput
                  type="textarea"
                  class="w-full {m[1].edit === MediaUpdateType.Delete
                    ? 'line-through'
                    : 'no-underline'}"
                  name={m[1].name}
                  label={m[1].name}
                  bind:value={m[1].value}
                  oninput={() => handleInputChange(m[1].name)}
                  disabled={frozenMeta.includes(m[1].name)} />
              {:else}
                <FormInput
                  class="w-full {m[1].edit === MediaUpdateType.Delete
                    ? 'line-through'
                    : 'no-underline'}"
                  name={m[1].name}
                  label={m[1].name}
                  bind:value={m[1].value}
                  oninput={() => handleInputChange(m[1].name)}
                  disabled={frozenMeta.includes(m[1].name)} />
              {/if}
              {#if !["name", "tags", "description", "artwork", ...frozenMeta].includes(m[1].name)}
                <Button.Root
                  class="flex h-8 w-8 items-center justify-center rounded-full p-2 hover:bg-zinc-400"
                  onclick={(e: MouseEvent) => {
                    handleInputDelete(m[1].name);
                    e.stopPropagation();
                  }}>
                  <i class="material-icons text-zinc-800 dark:text-zinc-200">
                    {m[1].edit === MediaUpdateType.Delete ? "restore_from_trash" : "delete"}
                  </i>
                </Button.Root>
              {/if}
            </div>
          {/each}
        </div>
      </section>
      <Dialog.Footer class="w-full">
        <Button.Root
          class="rounded-sm bg-zinc-400 px-4 py-1 text-black hover:bg-zinc-400/85"
          onclick={editSubmit}>
          Update
        </Button.Root>
      </Dialog.Footer>
    {:else}
      <p class="text-zinc-800 dark:text-zinc-200">No media selected</p>
    {/if}
  </Dialog.Content>
</Dialog.Root>

<style>
  .marginContainer {
    margin: 10px 0px;
  }

  input[type="file"] {
    display: none;
  }

  .metaName {
    color: #dededec7;
    font-size: 1rem;
    font-weight: 400;
    line-height: 1.4375em;
    letter-spacing: 0.00938em;
    transform: translate(-10px, 0px) scale(0.75);
  }
</style>
