<script lang="ts">
  import { getContextClient } from "@urql/svelte";
  import Dialog, { Title, Content, Actions } from "@smui/dialog";
  import TextField from "@smui/textfield";
  import Checkbox from "@smui/checkbox";
  import FormField from "@smui/form-field";
  import Separator from "@smui/list/src/Separator.svelte";
  import Select, { Option } from "@smui/select";
  import Button from "@smui/button";
  import IconButton from "@smui/icon-button";
  import Tags from "svelte-tags-input";
  import { currentUser, usersList, navNotifications } from "./AppStore";
  import { Role } from "../interfaces/user";
  import AppImgCarousel from "./AppImgCarousel.svelte";

  import {
    editMedia,
    collections,
    openInfo,
    currentMedia,
    database,
  } from "./AppStore";

  import {
    type MediaUpdateInput,
    MediaUpdateType,
    CollectionPositionType,
    MediaType,
    type MediaArt,
  } from "../interfaces/media";

  const frozenMeta = [
    "location",
    "playDate",
    "playCount",
    "size",
    "totalTime",
    "kind",
  ];
  const client = getContextClient();
  let formValues: { [index: string]: MediaUpdateInput } = {};
  let artList: MediaArt[] = [];
  let collectionSelect = "";
  let collectionPosition = 0;
  let newMetadataName = "";
  let userSelect;
  let recursive = false;
  let newPermissions: string[] = [];

  const initValues = () => {
    if ($editMedia.length) {
      if ($editMedia[0]._id === $currentMedia._id)
        currentMedia.set($editMedia[0]);

      artList = $editMedia[0].artwork.map((a) => ({
        fileName: a,
        file: null,
        fileData: "",
        edit: MediaUpdateType.Unchanged,
        notificationIdx: -1,
      }));

      formValues = {};

      formValues["tags"] = {
        name: "tags",
        value: $editMedia[0].tags,
        edit: MediaUpdateType.Unchanged,
      };

      formValues["name"] = {
        name: "name",
        value: $editMedia[0].name,
        edit: MediaUpdateType.Unchanged,
      };

      formValues["description"] = {
        name: "description",
        value: $editMedia[0].description,
        edit: MediaUpdateType.Unchanged,
      };

      for (let idx = 0; idx < $editMedia[0].metadata.length; idx++) {
        const m = $editMedia[0].metadata[idx];
        formValues[m.name] = {
          name: m.name,
          value: m.value,
          edit: MediaUpdateType.Unchanged,
        };
      }
    }
  };

  $: $editMedia, initValues();

  $: if ($database.initialized) {
    database.getUsers(client);
    database.getCollections(client);
  }

  const handleSetPermissions = () => {
    database.setPermissions(client, {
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
        }
      }),
    });
  };

  const handleInputAdd = () => {
    const nemName =
      newMetadataName.charAt(0) === "@"
        ? newMetadataName.substring(1)
        : newMetadataName;

    if (!formValues[nemName]) {
      formValues[nemName] = {
        name: nemName,
        value: newMetadataName.charAt(0) === "@" ? [] : "",
        edit: MediaUpdateType.Add,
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
    database.addCollection(client, {
      collectionID: collectionSelect,
      mediaID: $editMedia.map((m) => m._id),
      position: collectionPosition,
    });
  };

  const handleCollectionDelete = (id: string) => {
    database.deleteCollection(client, {
      mediaID: $editMedia.map((m) => m._id),
      collectionID: id,
    });
  };

  const editSubmit = (e) => {
    e.stopPropagation();
    const updates = Object.entries(formValues)
      .map((m) => m[1])
      .filter((m) => m.edit !== MediaUpdateType.Unchanged);

    if (
      artList.find(
        (a) =>
          a.edit === MediaUpdateType.Add &&
          a.notificationIdx > -1 &&
          $navNotifications[a.notificationIdx].completed
      ) ||
      artList.length !== $editMedia[0].artwork.length
    ) {
      updates.push({
        name: "artwork",
        edit: MediaUpdateType.Edit,
        value: artList.reduce((acc, cval) => {
          if (cval.edit === MediaUpdateType.Unchanged) {
            let fName = cval.fileName.split("/artwork/").slice(-1)[0];
            console.log(`/artwork/${fName}`);
            acc.push(`/artwork/${fName}`);
          } else if (
            cval.edit === MediaUpdateType.Add &&
            cval.notificationIdx > -1 &&
            $navNotifications[cval.notificationIdx].completed
          ) {
            acc.push(`/artwork/queue/${cval.fileName}`);
          }

          return acc;
        }, [] as string[]),
      });
    }

    database.updateMedia(client, {
      mediaID: $editMedia.map((m) => m._id),
      updates,
    });
  };

  $: if (!$openInfo) formValues = {};
</script>

<Dialog bind:open={$openInfo}>
  {#if $editMedia.length && $editMedia[0]._id}
    <Title>Editing {$editMedia[0].name}</Title>
    <Content>
      <div class="marginContainer">
        <h5>Collections</h5>
        {#if $editMedia[0].parents.length > 0}
          {#each $editMedia[0].parents as p}
            {#if p.parent.mediaType !== MediaType.Album}
              <div class="flexRowContainer">
                <p>{p.parent.name}</p>
                <IconButton
                  class="material-icons"
                  on:click={() => handleCollectionDelete(p.parent._id)}
                >
                  delete
                </IconButton>
              </div>
            {/if}
          {/each}
        {:else}
          <p>Not in a Collection</p>
        {/if}
      </div>
      <Separator />
      <div class="marginContainer">
        <h5>Add to Collection</h5>
        <div class="flexRowContainer">
          <Select
            style="width: 60%"
            id="collectionSelect"
            label="Collection"
            variant="outlined"
            bind:value={collectionSelect}
          >
            {#each $collections as c}
              <Option value={c._id}>
                {c.name}
              </Option>
            {/each}
          </Select>
          <Select
            style=" padding-left: 10px"
            id="collectionPosition"
            bind:value={collectionPosition}
            label="Position"
            variant="outlined"
          >
            <Option value={CollectionPositionType.Front}>Front</Option>
            <Option value={CollectionPositionType.Back}>Back</Option>
          </Select>
          <IconButton class="material-icons" on:click={handleCollectionAdd}>
            add
          </IconButton>
        </div>
      </div>
      {#if $currentUser.isAdmin}
        <Separator />
        <div class="marginContainer">
          <h5>Add User Permissions</h5>
          <div class="flexColumnContainer">
            <div class="flexRowContainer">
              <Select
                style=" width: 60%"
                id="userSelect"
                label="User"
                bind:value={userSelect}
                variant="outlined"
              >
                {#if $usersList.data}
                  {#each $usersList.data as u}
                    <Option value={u._id}>
                      {u.username}
                    </Option>
                  {/each}
                {/if}
              </Select>
            </div>
            <FormField>
              <Checkbox bind:checked={recursive} />
              <span slot="label">Recursive</span>
            </FormField>
            <div class="flexRowContainer">
              <div class="flexColumnContainer">
                <p>Permissions</p>
                <Tags
                  on:tags={(event) => {
                    newPermissions = event.detail.tags;
                  }}
                  addKeys={[9, 13]}
                  maxTags={5}
                  splitWith={","}
                  onlyUnique={true}
                  removeKeys={[8, 46]}
                  placeholder={"permissions"}
                  name="permissions"
                  id="permissions"
                  allowBlur={true}
                  minChars={3}
                  onlyAutocomplete
                  autoComplete={["read", "write", "admin"]}
                />
              </div>
              <Button
                style="margin: 10px"
                variant="raised"
                on:click={handleSetPermissions}
              >
                Set Permissions
              </Button>
            </div>
          </div>
        </div>
      {/if}
      <div class="flexRowContainer" style="margin: 8px;">
        <p class="metaName">Artwork</p>
        <AppImgCarousel bind:artList id={$editMedia[0]._id} edit />
      </div>
      <Separator />
      <div
        style="
              display: flex;
              flex-direction: row;
              align-items: center;
              gap: 5px;
            "
      >
        <p style="margin-top: 15px">Metadata</p>
        <TextField label="New Field" bind:value={newMetadataName} />
        <IconButton class="material-icons" on:click={handleInputAdd}>
          add
        </IconButton>
      </div>
      <div style="paddingLeft: 10px">
        {#each Object.entries(formValues) as m}
          <div
            style="
                    display: flex;
                    flex-direction: row;
                    align-items: center;
                    gap: 5px;"
          >
            {#if Array.isArray(m[1].value)}
              <p class="metaName">
                {m[1].name}
              </p>
              <Tags
                bind:tags={m[1].value}
                on:tags={(event) => {
                  formValues[m[1].name].value = event.detail.tags;
                  handleInputChange(m[1].name);
                }}
                addKeys={[9, 13]}
                splitWith={","}
                onlyUnique={true}
                removeKeys={[8, 46]}
                placeholder={m[1].name}
                name={m[1].name}
                id={m[1].name}
                allowBlur={true}
                minChars={3}
                allowPaste={true}
              />
            {:else}
              <TextField
                style={`text-decoration: ${
                  m[1].edit === MediaUpdateType.Delete ? "line-through" : "none"
                }`}
                name={m[1].name}
                label={m[1].name}
                bind:value={m[1].value}
                on:input={() => handleInputChange(m[1].name)}
                disabled={frozenMeta.includes(m[1].name)}
              />
            {/if}
            {#if !["name", "tags", "description", "artwork", ...frozenMeta].includes(m[1].name)}
              <IconButton
                class="material-icons"
                on:click={(e) => {
                  handleInputDelete(m[1].name);
                  e.stopPropagation();
                }}
              >
                {m[1].edit === MediaUpdateType.Delete
                  ? "restore_from_trash"
                  : "delete"}
              </IconButton>
            {/if}
          </div>
        {/each}
      </div>
    </Content>
    <Actions>
      <Button variant="raised" color="primary" on:click={editSubmit}>
        Update
      </Button>
    </Actions>
  {:else}
    <Content>No media selected</Content>
  {/if}
</Dialog>

<style>
  .marginContainer {
    margin: 10px 0px;
  }

  .flexRowContainer {
    display: flex;
    flex-direction: row;
    align-items: center;
  }

  .flexColumnContainer {
    display: flex;
    flex-direction: column;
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
