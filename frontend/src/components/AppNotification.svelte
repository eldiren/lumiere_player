<script lang="ts">
  import axios from "axios";
  import LinearProgress from "@smui/linear-progress";
  import { Directory, Filesystem } from "@capacitor/filesystem";
  import write_blob from "capacitor-blob-writer";
  import { queryStore, getContextClient } from "@urql/svelte";
  import { getMediaQuery } from "../graphql";
  import type { GetMediaQueryData, GetMediaQueryVars } from "../interfaces/media";
  import { NavOperationType } from "../interfaces/navnotification";
  import IconButton from "@smui/icon-button";
  import List, { Item, } from "@smui/list";

  import {
    database,
    navNotifications,
    notificationDrawerOpen,
  } from "./AppStore";
  
  const client = getContextClient();

  let newMedia = "";
  let activeID = "";

  queryStore<GetMediaQueryData, GetMediaQueryVars>({
    client,
    query: getMediaQuery,
    variables: { mediaID: newMedia },
  });

  $: {
    if ($navNotifications.length > 0) {
      if (!activeID) {
        const newNotitifications = $navNotifications.filter(
          (n) => !n.completed
        );
        if (newNotitifications.length > 0) {
          activeID = newNotitifications[0].id;

          if (newNotitifications[0].operation == NavOperationType.Upload) {
            if (newNotitifications[0].file) {
              axios
                .put(newNotitifications[0].url, newNotitifications[0].file, {
                  headers: { "Content-Type": newNotitifications[0].file.type },
                  onUploadProgress: (progressEvent: ProgressEvent) => {
                    const { loaded, total } = progressEvent;
                    navNotifications.editNotification(activeID, {
                      progress: Math.floor((loaded * 100) / total),
                      loaded,
                      total,
                    });
                  },
                })
                .then(() => {
                  navNotifications.editNotification(activeID, {
                    completed: true,
                  });
                  activeID = "";
                })
                .catch(() => {
                  navNotifications.editNotification(activeID, {
                    note: "Failed: " + newNotitifications[0].note,
                  });
                  activeID = "";
                });
            }
          } else if (
            newNotitifications[0].operation == NavOperationType.Download
          ) {
            if (newNotitifications[0].extraInfo?.id) {
              const fileName = newNotitifications[0].url
                .split("/")
                .slice(-1)[0];

              Filesystem.stat({
                path: fileName,
                directory: Directory.Documents,
              })
                .then(() => {
                  database.addStorageMedia(
                    newNotitifications[0].extraInfo.id,
                    fileName
                  );
                  newMedia = newNotitifications[0].extraInfo.id;
                  activeID = "";
                })
                .catch((err) => {
                  axios
                    .get(newNotitifications[0].url, {
                      responseType: "blob",
                      onDownloadProgress: (progressEvent: ProgressEvent) => {
                        const { loaded, total } = progressEvent;

                        navNotifications.editNotification(activeID, {
                          progress: Math.floor((loaded * 100) / total),
                          loaded,
                          total,
                        });
                      },
                    })
                    .then(async (response) => {
                      const completeWrite = () => {
                        database.addStorageMedia(
                          newNotitifications[0].extraInfo.id,
                          fileName
                        );
                        newMedia = newNotitifications[0].extraInfo.id;

                        navNotifications.editNotification(activeID, {
                          completed: true,
                        });
                        activeID = "";
                      };

                      await write_blob({
                        path: fileName,
                        blob: response.data,
                        fast_mode: true,
                        directory: Directory.Documents,
                        on_fallback(err) {
                          console.log(`Hit fallback: ${err}`);

                          completeWrite();
                        },
                      });

                      completeWrite();
                    })
                    .catch((error) => {
                      console.log(error);
                    });
                });
            }
          }
        }
      }
    }
  }
</script>

<List twoLine>
  {#each $navNotifications as notification (notification.id)}
    <Item>
      <div style="display: flex; flex-direction: column;">
        <div class="notificationTitle">{notification.note}</div>
        <div>
          {#if notification.completed}
            <div style="display: flex; flex-direction: row;">
              <p>Completed</p>
              <IconButton
                class="material-icons"
                on:click={() =>
                  navNotifications.removeNavNotification(notification.id)}
                >close</IconButton
              >
            </div>
          {:else}
            <LinearProgress progress={notification.progress / 100} />
          {/if}
        </div>
      </div>
    </Item>
  {/each}
</List>
{#if $navNotifications.length === 0}
  <div style="display:flex;">
    <p>No notifications</p>
    <IconButton
      class="material-icons"
      on:click={() => notificationDrawerOpen.set(false)}>close</IconButton
    >
  </div>
{/if}

<style>
  .notificationTitle {
    width: 30vw;
    white-space: nowrap;
    overflow: hidden;
    text-align: center;
  }
</style>
