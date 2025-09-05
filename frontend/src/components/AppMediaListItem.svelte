<script lang="ts">
  import { getContextClient } from "@urql/svelte";
  import { type Media, MediaType, IDQuickPlay } from "../interfaces/media";
  import { playlist, database, editMedia, appDrawerOpen } from "./AppStore";
  import Checkbox from "@smui/checkbox";
  import { Icon } from "@smui/button";
  import { createEventDispatcher } from "svelte";
  import IconButton from "@smui/icon-button";
  import Tooltip, { Wrapper } from "@smui/tooltip";
  import { Item, Separator, Text, PrimaryText, SecondaryText, Graphic, Meta } from "@smui/list";
  import UnknownMusic from "../assets/img/unknown_music.png";
  import UnknownVideo from "../assets/img/unknown_video.png";
  import UnknownCollection from "../assets/img/unknown_collection.png";

  export let media: Media;
  export let showSelect: boolean;
  export let selected: boolean;
  let mediaIcon: string;

  const client = getContextClient();
  const dispatch = createEventDispatcher();

  const getCoverArt = () => {
    if (media.artwork.length) return media.artwork[0];
    else if (media.mediaType === MediaType.AudioTrack) return UnknownMusic;
    else if (media.mediaType === MediaType.VideoTrack) return UnknownVideo;
    else return UnknownCollection;
  };

  $: {
    mediaIcon = {
      [MediaType.AudioTrack]: "audiotrack",
      [MediaType.VideoTrack]: "movie",
      [MediaType.Playlist]: "perm_media",
      [MediaType.Collection]: "perm_media",
      [MediaType.Album]: "album"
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
          offsetID: ""
        });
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
      role="presentation"
    >
      <img
        style="width: 7vh; height: 7vh; object-fit: contain;"
        src={getCoverArt()}
        alt="Album Art"
      />
    </div>
  </Graphic>
  <Text>
    <PrimaryText>
      <Icon class="material-icons">{mediaIcon}</Icon>
      {media.name}
    </PrimaryText>
    <SecondaryText>{media.metadata.find((e) => e.name === "artist")?.value || ""}</SecondaryText>
  </Text>
  <Meta>
    <div style="display: flex; align-items: center">
      <Icon class="material-icons">{database.isLocal(media._id) ? "storage" : ""}</Icon>
      {#if $playlist.id !== IDQuickPlay}
        <Wrapper>
          <IconButton
            class="material-icons"
            style="margin-left: auto;"
            on:click={(e) => {
              database.addQuickPlay({ mediaID: [media._id] });
              e.stopPropagation();
            }}
          >
            add_to_queue
          </IconButton>
          <Tooltip>Add to quick play</Tooltip>
        </Wrapper>
      {:else}
        <Wrapper>
          <IconButton
            class="material-icons"
            style="margin-left: auto;"
            on:click={(e) => {
              database.deleteCollection(client, {
                mediaID: [media._id],
                collectionID: IDQuickPlay
              });
            }}
          >
            remove_from_queue
          </IconButton>
          <Tooltip>Remove from quick play</Tooltip>
        </Wrapper>
      {/if}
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
