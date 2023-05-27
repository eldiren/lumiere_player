<script lang="ts">
  import { getContextClient } from "@urql/svelte";
  import { type Media, MediaType } from "../interfaces/media";
  import { playlist, database, currentMedia } from "./AppStore";
  import Checkbox from "@smui/checkbox";
  import { Icon } from "@smui/button";
  import { createEventDispatcher } from "svelte";
  import IconButton from "@smui/icon-button";
  import { editMedia, appDrawerOpen } from "./AppStore";

  import {
    Item,
    Separator,
    Text,
    PrimaryText,
    SecondaryText,
    Graphic,
    Meta,
  } from "@smui/list";

  export let media: Media;
  export let showSelect: boolean;
  export let selected: boolean;
  let mediaIcon: string;
  let mediaImg: string;

  const client = getContextClient();
  const dispatch = createEventDispatcher();

  $: {
    mediaIcon = {
      [MediaType.AudioTrack]: "audiotrack",
      [MediaType.VideoTrack]: "movie",
      [MediaType.Playlist]: "perm_media",
      [MediaType.Collection]: "perm_media",
      [MediaType.Album]: "album",
      [MediaType.YouTube]: "subscriptions",
    }[media.mediaType];
  }
</script>

<Item
  on:click={() => {
    switch (media.mediaType) {
      case MediaType.AudioTrack:
      case MediaType.VideoTrack:
        database.getMedia(client, media._id, true);
        break;
      case MediaType.Playlist:
      case MediaType.Album:
      case MediaType.Collection:
        playlist.set({
          id: media._id,
          name: media.name,
          mediaType: media.mediaType,
          offsetID: "",
        });
        break;
      case MediaType.YouTube:
        currentMedia.set(media)
        break;
    }
  }}
>
  <Graphic>
    {#if showSelect}
      <Checkbox
        bind:checked={selected}
        on:click={(e) => {
          dispatch("select");
          e.stopPropagation();
        }}
      />
    {/if}
    <div
      on:mousedown={() => dispatch("startDrag")}
      on:touchstart={() => dispatch("startDrag")}
      on:mouseup={() => dispatch("stopDrag")}
      on:touchend={() => dispatch("stopDrag")}
    >
      {#if media.artwork.length}
        <img
          style="width: 7vh; height: 7vh; object-fit: contain;"
          src={media.artwork[0]}
          alt="Album Art"
        />
      {:else}
        <Icon class="material-icons">help</Icon>
      {/if}
    </div>
  </Graphic>
  <Text>
    <PrimaryText>
      <Icon class="material-icons">{mediaIcon}</Icon>
      {media.name}
    </PrimaryText>
    <SecondaryText
      >{media.metadata.find((e) => e.name === "artist")?.value || ""}
    </SecondaryText>
  </Text>
  <Meta>
    <div style="display: flex; align-items: center">
      <Icon class="material-icons"
        >{database.isLocal(media._id) ? "storage" : ""}</Icon
      >
      <IconButton
        class="material-icons"
        on:click={(e) => {
          editMedia.set([media]);
          appDrawerOpen.set(true);
          e.stopPropagation();
        }}
      >
        menu
      </IconButton>
    </div>
  </Meta>
</Item>
<Separator />
