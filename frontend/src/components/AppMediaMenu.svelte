<script lang="ts">
  import { getContextClient } from "@urql/svelte";
  import { NavOperationType } from "../interfaces/navnotification";
  import { StarRating } from "attractions";
  import { Icon } from "@smui/button";
  import Accordion, { Panel, Header, Content } from "@smui-extra/accordion";
  import IconButton from "@smui/icon-button";
  import List, { Item, Text } from "@smui/list";
  import { MediaType, MediaUpdateType } from "../interfaces/media";
  import AppImgCarousel from "./AppImgCarousel.svelte";

  import {
    openInfo,
    editMedia,
    navNotifications,
    playlist,
    appDrawerOpen,
    database,
  } from "./AppStore";

  const client = getContextClient();
  let collectionPanelOpen = false;
  let rating: number;

  const handleRatingChange = (e: any) => {
    database.changeRating(client, {
      mediaID: $editMedia[0]._id,
      rating: (e.detail.nativeEvent.target.__value * 100) / 5,
    });
  };

  const handleDownloadMedia = () => {
    const mediaUri = $editMedia[0].metadata.find(
      (e: any) => e.name === "location"
    )?.value;

    if (mediaUri) {
      navNotifications.addNavNotification({
        id: crypto.randomUUID(),
        file: null,
        note: `Downloading ${$editMedia[0].name}`,
        operation: NavOperationType.Download,
        url: mediaUri,
        extraInfo: {
          id: $editMedia[0]._id,
        },
        completed: false,
        loaded: 0,
        total: 0,
      });
    }

    appDrawerOpen.set(false);
  };

  $: $editMedia.length && (rating = ($editMedia[0].rating / 100) * 5);
</script>

{#if $editMedia.length && $editMedia[0]._id}
  <List>
    <StarRating
      name="rating"
      bind:value={rating}
      on:change={handleRatingChange}
    />
    <Item
      on:click={() => database.addQuickPlay({ mediaID: [$editMedia[0]._id] })}
    >
      <Text>Add To Quick Play</Text>
    </Item>
    <Item
      on:click={() => {
        openInfo.set(true);
        appDrawerOpen.set(false);
      }}
    >
      <Text>Info</Text>
    </Item>
    <Item on:click={handleDownloadMedia}>
      <Text>Download</Text>
    </Item>
    <Item
      disabled={$editMedia[0].parents.filter(
        (p) => p.parent.mediaType === MediaType.Album
      ).length < 1}
      on:click={() => {
        const albumData = $editMedia[0].parents.find(
          (p) => p.parent.mediaType === MediaType.Album
        );
        if (albumData) {
          playlist.set({
            id: albumData.parent._id,
            name: albumData.parent.name,
            mediaType: MediaType.Album,
            offsetID: "",
          });
        }
        appDrawerOpen.set(false);
      }}
    >
      <Text>Go to Album</Text>
    </Item>
    <Accordion>
      <Panel>
        <div style="padding: 0 8px; margin: 8px; font-size: 14px">
          <Header>
            <div
              style="display: flex; flex-direction: row; align-items: center;"
            >
              Show in Collection
              <IconButton slot="icon" toggle pressed={collectionPanelOpen}>
                <Icon class="material-icons" on>expand_less</Icon>
                <Icon class="material-icons">expand_more</Icon>
              </IconButton>
            </div>
          </Header>
        </div>
        <Content>
          <List>
            {#each $editMedia[0].parents as p}
              <Item
                on:click={() => {
                  playlist.set({
                    id: p.parent._id,
                    name: p.parent.name,
                    mediaType: MediaType.Playlist,
                    offsetID: $editMedia[0]._id,
                  });
                }}
              >
                <Text>{p.parent.name}</Text>
              </Item>
            {/each}
          </List>
        </Content>
      </Panel>
    </Accordion>
    <Item
      on:click={() => {
        database.deleteMedia(client, { mediaID: [$editMedia[0]._id] });
        appDrawerOpen.set(false);
      }}
    >
      <Text>Delete</Text>
    </Item>
  </List>
  <div style="margin: 16px">
    <p class="metaName">Artwork</p>
    <AppImgCarousel
      artList={$editMedia[0].artwork.map((a) => ({
        fileName: a,
        file: null,
        fileData: "",
        edit: MediaUpdateType.Unchanged,
        notificationIdx: -1,
      }))}
    />

    <p class="metaName">Description</p>
    <p>{$editMedia[0].description}</p>
  </div>
{:else}
  <div style="display: flex;">
    <p>No media selected</p>
    <IconButton
      class="material-icons"
      on:click={() => appDrawerOpen.set(false)}
    >
      close
    </IconButton>
  </div>
{/if}
