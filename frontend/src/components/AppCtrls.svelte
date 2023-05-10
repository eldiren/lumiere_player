<script lang="ts">
  import { getContextClient } from "@urql/svelte";
  import IconButton from "@smui/icon-button";
  import Button from "@smui/button";
  import TextField from "@smui/textfield";
  import Slider from "@smui/slider";
  import Menu from "@smui/menu";
  import { Capacitor } from "@capacitor/core";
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

  let noteValue = "";
  let client = getContextClient();
  let bookmarkAddMenu: Menu;
  let speedMenu: Menu;
  let speedAnchor: HTMLDivElement;
  let speedAnchorClasses: { [k: string]: boolean } = {};
  let ctrlsClass = ["ios", "android"].includes(Capacitor.getPlatform())
    ? "playerCtrlMobileContainer"
    : "playerCtrlContainer";
  let ytbookmark: boolean = false;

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
      <div
        class={ctrlsClass}
        style="--ctrls-bg: {fullscreen
          ? 'linear-gradient(rgba(0, 0, 0, .25), #151515FF)'
          : '#757575'}"
      >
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
                class={ytbookmark
                  ? "material-icons"
                  : "material-icons-two-tone"}
                on:click={() => (ytbookmark = !ytbookmark)}
                >subscriptions</IconButton
              >
            </div>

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
    background: var(--ctrls-bg);
  }

  .playerCtrlMobileContainer {
    display: grid;
    grid-template: "time" 1fr "track" 1fr "ctrls" 1fr / 1fr;
    background: var(--ctrls-bg);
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
