<script lang="ts">
  import { mutationStore, getContextClient, queryStore } from "@urql/svelte";
  import { NavOperationType } from "../interfaces/navnotification";
  import { StarRating } from "attractions";
  import { Icon } from "@smui/button";
  import Accordion, { Panel, Header, Content } from "@smui-extra/accordion";
  import IconButton from "@smui/icon-button";
  import List, { Item, Text } from "@smui/list";
  import type { OperationResultStore } from "@urql/svelte/dist/types/common";

  import {
    changeRatingMutation,
    deleteMediaMutation,
    getMediaQuery,
  } from "../graphql";

  import {
    openInfo,
    editMedia,
    navNotifications,
    playlist,
    appDrawerOpen,
  } from "./AppStore";

  import {
    MediaType,
    type ChangeRatingMutationData,
    type ChangeRatingMutationVars,
    type DeleteMediaMutationData,
    type DeleteMediaMutationVars,
    type GetMediaQueryData,
    type GetMediaQueryVars,
  } from "../interfaces/media";

  const client = getContextClient();
  let collectionPanelOpen = false;
  let rating: number;
  let getMediaResult: OperationResultStore<
    GetMediaQueryData,
    GetMediaQueryVars
  >;

  const handleRatingChange = (e: any) => {
    mutationStore<any, ChangeRatingMutationData, ChangeRatingMutationVars>({
      client,
      query: changeRatingMutation,
      variables: {
        mediaID: $getMediaResult.data.getMedia._id,
        rating: (e.detail.nativeEvent.target.__value * 100) / 5,
      },
    });
  };

  const handleDownloadMedia = () => {
    const mediaUri = $getMediaResult.data.getMedia.metadata.find(
      (e: any) => e.name === "location"
    )?.value;

    if (mediaUri) {
      navNotifications.addNavNotification({
        id: crypto.randomUUID(),
        file: null,
        note: `Downloading ${$getMediaResult.data.getMedia.name}`,
        operation: NavOperationType.Download,
        url: mediaUri,
        extraInfo: {
          id: $getMediaResult.data.getMedia._id,
        },
        completed: false,
        loaded: 0,
        progress: 0,
        total: 0,
      });
    }

    appDrawerOpen.set(false);
  };

  const handleDeleteMedia = () => {
    mutationStore<any, DeleteMediaMutationData, DeleteMediaMutationVars>({
      client,
      query: deleteMediaMutation,
      variables: { mediaID: [$getMediaResult.data.getMedia._id] },
    });
  };

  $: if ($editMedia && $editMedia.length > 0) {
    getMediaResult = queryStore<GetMediaQueryData, GetMediaQueryVars>({
      client,
      query: getMediaQuery,
      variables: { mediaID: $editMedia[0]._id },
    });
  }

  $: if ($getMediaResult && !$getMediaResult.fetching && $getMediaResult.data) {
    rating = ($getMediaResult.data.getMedia.rating / 100) * 5;
  }
</script>

{#if $editMedia.length > 0 && $getMediaResult && !$getMediaResult.fetching && $getMediaResult.data}
  <List>
    <StarRating
      name="rating"
      bind:value={rating}
      on:change={handleRatingChange}
    />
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
      disabled={$getMediaResult.data.getMedia.parents.filter(
        (p) => p.parent.mediaType === MediaType.Album
      ).length < 1}
      on:click={() => {
        const albumData = $getMediaResult.data.getMedia.parents.find(
          (p) => p.parent.mediaType === MediaType.Album
        );

        if (albumData) {
          playlist.set({
            id: albumData.parent._id,
            name: albumData.parent.name,
            mediaType: MediaType.Album,
            offsetID: "",
            reset: false,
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
            {#each $getMediaResult.data.getMedia.parents as p}
              <Item
                on:click={() => {
                  playlist.set({
                    id: p.parent._id,
                    name: p.parent.name,
                    mediaType: MediaType.Playlist,
                    offsetID: $getMediaResult.data.getMedia._id,
                    reset: false,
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
    <Item on:click={handleDeleteMedia}>
      <Text>Delete</Text>
    </Item>
  </List>
{:else}
  <div style="display: flex;">
    <p>No media selected</p>
    <IconButton class="material-icons" on:click={() => appDrawerOpen.set(false)}
      >close</IconButton
    >
  </div>
{/if}
