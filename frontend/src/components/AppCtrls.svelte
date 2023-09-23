<script lang="ts">
  import { getContextClient } from "@urql/svelte";
  import { Capacitor } from "@capacitor/core";
  import AppSlider from "./AppSlider.svelte";
  import IconButton from "@smui/icon-button";
  import Button from "@smui/button";
  import TextField from "@smui/textfield";
  import Menu from "@smui/menu";
  import { Anchor } from "@smui/menu-surface";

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
    database,
    playbackSpeed,
    muted,
  } from "./AppStore";

  import List, {
    Item,
    Text,
    PrimaryText,
    SecondaryText,
    Meta,
  } from "@smui/list";

  export let style: any = undefined;
  export let fullscreen = false;

  let artist = "";
  let album = "";
  let noteValue = "";
  let client = getContextClient();
  let bookmarkAddMenu: Menu;
  let speedMenu: Menu;
  let speedAnchor: HTMLDivElement;
  let speedAnchorClasses: { [k: string]: boolean } = {};
  let ytbookmark: boolean = false;

  const millisecondsToTime = (time: number) => {
    return new Date(1000 * time).toISOString().substr(11, 8);
  };

  $: {
    artist =
      $currentMedia.metadata.find((m) => m.name === "artist")?.value || "";
    album = $currentMedia.metadata.find((m) => m.name === "album")?.value || "";
  }
</script>

<div
  class="mainContainer"
  {style}
  on:click={(e) => e.stopPropagation()}
  on:keypress={(e) => e.stopPropagation()}
>
  <div
    class="playerCtrlContainer"
    style="--ctrls-bg: {fullscreen
      ? 'linear-gradient(rgba(0, 0, 0, .25), #151515FF)'
      : '#757575'}"
  >
    <div class="timeslider">
      {#if !["ios", "android"].includes(Capacitor.getPlatform())}
        <div class="vol">
          <div
            class="material-icons"
            on:click={() => muted.set(!$muted)}
            on:keypress={() => muted.set(!$muted)}
          >
            {$muted ? "volume_mute" : "volume_up"}
          </div>
          <div class="volSlider" id="volSlider">
            <AppSlider min={0} max={1} step={0.01} bind:value={$vol} />
          </div>
        </div>
      {/if}
      <AppSlider min={0} max={$duration || 1} bind:value={$currentTime} />
    </div>

    <div class="playCtrls">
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
    </div>

    <div class="timesContainer">
      <div>{millisecondsToTime($currentTime)}</div>
      <div style="margin: 0px 5px;">/</div>
      <div>{millisecondsToTime($duration)}</div>
    </div>
    <div class="trackTitle">{$currentMedia.name}</div>

    <div class="metaMenu">
      <IconButton
        class="material-icons"
        style="margin-left: auto;"
        on:click={(e) => {
          editMedia.set([$currentMedia]);
          appDrawerOpen.set(true);
          e.stopPropagation();
        }}
      >
        menu
      </IconButton>
    </div>

    <div class="meta">
      <div class="metaTitle">{artist}</div>
      {#if artist && album}•{/if}
      <div class="metaTitle">{album}</div>
    </div>

    <div class="secondaryCtrls">
      <IconButton
        class="material-icons"
        on:click={() => bookmarkAddMenu.setOpen(true)}
      >
        bookmark_add
      </IconButton>

      <Menu bind:this={bookmarkAddMenu}>
        <TextField bind:value={noteValue} />
        <div style="display: flex; align-items: center;">
          <Button
            on:click={() => {
              database.addBookmark(client, {
                mediaID: $currentMedia._id,
                note: noteValue,
                time: $currentTime,
                ytID: ytbookmark ? noteValue : undefined,
              });

              noteValue = "";
              bookmarkAddMenu.setOpen(false);
            }}
          >
            Add
          </Button>
          <IconButton
            class={ytbookmark ? "material-icons" : "material-icons-two-tone"}
            on:click={() => (ytbookmark = !ytbookmark)}
            >subscriptions</IconButton
          >
        </div>

        <List>
          {#each $currentMedia.bookmarks as bookmark}
            <Item on:click={() => currentTime.set(bookmark.time)}>
              <Text>
                <PrimaryText>{millisecondsToTime(bookmark.time)}</PrimaryText>
                <SecondaryText>{bookmark.note}</SecondaryText>
              </Text>
              <Meta>
                <IconButton
                  class="material-icons"
                  on:click={() => {
                    database.removeBookmark(client, {
                      mediaID: $currentMedia._id,
                      time: bookmark.time,
                    });
                  }}
                >
                  delete
                </IconButton>
              </Meta>
            </Item>
          {/each}
        </List>
      </Menu>
      <div
        class={Object.keys(speedAnchorClasses).join(" ")}
        use:Anchor={{
          addClass: (className) => {
            if (!speedAnchorClasses[className]) {
              speedAnchorClasses[className] = true;
            }
          },
          removeClass: (className) => {
            if (speedAnchorClasses[className]) {
              delete speedAnchorClasses[className];
              speedAnchorClasses = speedAnchorClasses;
            }
          },
        }}
        bind:this={speedAnchor}
      >
        <IconButton
          class="material-icons"
          on:click={() => speedMenu.setOpen(true)}
        >
          speed
        </IconButton>
      </div>
      <Menu
        bind:this={speedMenu}
        anchor={false}
        bind:anchorElement={speedAnchor}
      >
        <List>
          {#each [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75] as time}
            <Item on:click={() => playbackSpeed.set(time)}>
              <Text>
                <PrimaryText>{time}</PrimaryText>
              </Text>
            </Item>
          {/each}
        </List>
      </Menu>
      <IconButton
        class="material-icons"
        on:click={() => toggleFullscreen.set(true)}
      >
        fullscreen
      </IconButton>
      <IconButton class="material-icons" on:click={() => togglePip.set(true)}>
        picture_in_picture
      </IconButton>
    </div>
  </div>
</div>

<style>
  .playerCtrlContainer {
    display: grid;
    background: var(--ctrls-bg);
    padding: 10px;
    align-items: center;
    gap: 5px;
    grid-template-rows: 24px 1fr 1fr;
    grid-template-columns: 0.5fr 0.5fr 3fr 0.2fr;
    grid-template-areas:
      "timeslider timeslider timeslider timeslider"
      "playctrls time title menu"
      "meta meta secondaryctls secondaryctls";
  }

  .timeslider {
    grid-area: timeslider;
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .trackTitle {
    grid-area: title;
    font-size: smaller;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }

  .meta {
    grid-area: meta;
    display: flex;
    gap: 0.5em;
  }

  .metaTitle {
    font-size: smaller;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }

  .metaMenu {
    grid-area: menu;
    justify-self: end;
  }

  .timesContainer {
    grid-area: time;
    display: flex;
    font-size: smaller;
    white-space: nowrap;
    overflow: hidden;
    width: 109px;
  }

  .mainContainer {
    width: 100%;
    height: 100%;
  }

  .playCtrls {
    grid-area: playctrls;
    display: flex;
    align-items: center;
    gap: 10px;
    justify-content: space-around;
  }

  .vol {
    display: flex;
    align-items: center;
  }

  .volSlider {
    display: none;
  }

  .vol:hover div#volSlider {
    display: block;
  }

  .secondaryCtrls {
    grid-area: secondaryctls;
    display: flex;
    justify-content: flex-end;
  }

  @media only screen and (max-width: 600px) {
    .mainContainer {
      width: 100vw;
    }
    .playerCtrlContainer {
      grid-template-rows: 24px 1fr 32px 32px 1fr;
      grid-template-columns: 3fr 1fr;
      grid-template-areas:
        "timeslider time"
        "playctrls menu"
        "title title"
        "meta meta"
        "secondaryctls secondaryctls";
    }
  }
</style>
