<script lang="ts">
  import { mutationStore, getContextClient } from "@urql/svelte";
  import { addBookmarkMutation, removeBookmarkMutation } from "../graphql";
  import IconButton from "@smui/icon-button";
  import Button from "@smui/button";
  import TextField from "@smui/textfield";
  import Slider from "@smui/slider";
  import Menu from "@smui/menu";
  import { Capacitor } from "@capacitor/core";

  import {
    currentMedia,
    togglePrevMedia,
    toggleNextMedia,
    vol,
    playing,
    currentTime,
    toggleFullscreen,
    togglePip,
    togglePlay,
    duration,
    editMedia,
    appDrawerOpen,
  } from "./AppStore";

  import type {
    AddBookmarkMutationData,
    AddBookmarkMutationVars,
    RemoveBookmarkMutationData,
    RemoveBookmarkMutationVars,
  } from "../interfaces/media";

  import List, {
    Item,
    Text,
    PrimaryText,
    SecondaryText,
    Meta,
  } from "@smui/list";

  export let style: any = undefined;

  let noteValue = "";
  let client = getContextClient();
  let bookmarkAddMenu: Menu;
  let ctrlsClass = ["ios", "android"].includes(Capacitor.getPlatform())
    ? "playerCtrlMobileContainer"
    : "playerCtrlContainer";

  const handleAddBookmark = (time: number, note: string) => {
    mutationStore<any, AddBookmarkMutationData, AddBookmarkMutationVars>({
      client,
      query: addBookmarkMutation,
      variables: {
        mediaID: $currentMedia._id,
        time,
        note,
      },
    });

    noteValue = "";

    bookmarkAddMenu.setOpen(false);
  };

  const handleRemoveBookmark = (time: number) => {
    mutationStore<any, RemoveBookmarkMutationData, RemoveBookmarkMutationVars>({
      client,
      query: removeBookmarkMutation,
      variables: {
        mediaID: $currentMedia._id,
        time,
      },
    });
  };

  const millisecondsToTime = (time: number) => {
    return new Date(1000 * time).toISOString().substr(11, 8);
  };
</script>

<div
  on:click={(e) => e.stopPropagation()}
  on:keypress={(e) => e.stopPropagation()}
>
  <div class="mainContainer" {style}>
    <div>
      <div class={ctrlsClass}>
        {#if !["ios", "android"].includes(Capacitor.getPlatform())}
          <div class="vol">
            <Slider min={0} max={1} step={0.01} bind:value={$vol} />
          </div>
        {/if}
        <div class="timesContainer">
          <p>{millisecondsToTime($currentTime)}</p>
          <p class="trackTitle">{$currentMedia.name}</p>
          <p>{millisecondsToTime($duration)}</p>
          <IconButton
            class="material-icons"
            on:click={(e) => {
              editMedia.set([$currentMedia]);
              appDrawerOpen.set(true);
              e.stopPropagation();
            }}
          >
            menu
          </IconButton>
        </div>
        <div class="timeTrack">
          <Slider min={0} max={$duration || 1} bind:value={$currentTime} />
        </div>
        <div class="playerCtrls">
          <IconButton
            class="material-icons"
            on:click={() => bookmarkAddMenu.setOpen(true)}
          >
            bookmark_add
          </IconButton>
          <Menu bind:this={bookmarkAddMenu}>
            <TextField bind:value={noteValue} />
            <Button on:click={() => handleAddBookmark($currentTime, noteValue)}>
              Add
            </Button>
            <List>
              {#each $currentMedia.bookmarks as bookmark}
                <Item on:click={() => currentTime.set(bookmark.time)}>
                  <Text>
                    <PrimaryText
                      >{millisecondsToTime(bookmark.time)}</PrimaryText
                    >
                    <SecondaryText>{bookmark.note}</SecondaryText>
                  </Text>
                  <Meta>
                    <IconButton
                      class="material-icons"
                      on:click={() => handleRemoveBookmark(bookmark.time)}
                    >
                      delete
                    </IconButton>
                  </Meta>
                </Item>
              {/each}
            </List>
          </Menu>
          <IconButton
            class="material-icons"
            on:click={() => ($togglePrevMedia = true)}
          >
            skip_previous
          </IconButton>
          <IconButton
            class="material-icons"
            on:click={() => {
              togglePlay.set(true);
            }}
          >
            {$playing ? "pause" : "play_circle_filled"}
          </IconButton>
          <IconButton
            class="material-icons"
            on:click={() => ($toggleNextMedia = true)}
          >
            skip_next
          </IconButton>
          <IconButton
            class="material-icons"
            on:click={() => toggleFullscreen.set(true)}
          >
            fullscreen
          </IconButton>
          <IconButton
            class="material-icons"
            on:click={() => togglePip.set(true)}
          >
            picture_in_picture
          </IconButton>
        </div>
      </div>
    </div>
  </div>
</div>

<style>
  .trackTitle {
    font-size: larger;
    width: 30vw;
    white-space: nowrap;
    overflow: hidden;
    text-align: center;
  }

  .mainContainer {
    width: 100%;
    height: 100%;
  }

  .playerCtrls {
    display: flex;
    grid-area: ctrls;
    justify-content: center;
  }

  .playerCtrlContainer {
    display: grid;
    grid-template: "vol time" 1fr "vol track" 1fr "vol ctrls" 1fr / 1fr 3fr;
    background-color: #757575;
  }

  .playerCtrlMobileContainer {
    display: grid;
    grid-template: "time" 1fr "track" 1fr "ctrls" 1fr / 1fr;
    background-color: #757575;
  }

  .timesContainer {
    display: flex;
    justify-content: space-around;
    align-items: center;
    grid-area: time;
  }

  .timeTrack {
    grid-area: "track";
  }

  .vol {
    padding: 20px;
    align-self: center;
    grid-area: vol;
    width: 100%;
  }
</style>
