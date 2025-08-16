<script lang="ts">
  import axios, { type AxiosProgressEvent } from "axios";
  import LinearProgress from "@smui/linear-progress";
  import { NavOperationType } from "../interfaces/navnotification";
  import IconButton from "@smui/icon-button";
  import List, { Item } from "@smui/list";
  import { FileTransferObject } from "@awesome-cordova-plugins/file-transfer";
  import { database, navNotifications, notificationDrawerOpen, storageUrl } from "./AppStore";
  import { MediaUpdateType } from "../interfaces/media";
  import { getContextClient } from "@urql/svelte";
  import { emit } from "../utils/eventBus";

  const client = getContextClient();

  let activeID = "";

  $: {
    if ($navNotifications.length > 0) {
      if ($navNotifications.find((n) => n.id === activeID)?.completed) activeID = "";

      if (!activeID) {
        const newNotitifications = $navNotifications.filter((n) => !n.completed && !n.failed);
        if (newNotitifications.length > 0) {
          activeID = newNotitifications[0].id;

          if (newNotitifications[0].operation == NavOperationType.Upload) {
            if (newNotitifications[0].file) {
              axios
                .put(newNotitifications[0].url, newNotitifications[0].file, {
                  headers: { "Content-Type": newNotitifications[0].file.type },
                  onUploadProgress: (progressEvent: AxiosProgressEvent) => {
                    const { loaded, total } = progressEvent;
                    navNotifications.editNotification(activeID, {
                      loaded,
                      total
                    });
                  }
                })
                .then(() => {
                  navNotifications.editNotification(activeID, {
                    completed: true
                  });

                  const notification = $navNotifications.find((n) => n.id === activeID);

                  if (notification) {
                    if (
                      "update" in notification.extraInfo &&
                      notification.extraInfo.update === "artwork"
                    ) {
                      {
                        database.updateMedia(client, {
                          mediaID: notification.extraInfo.id,
                          updates: [
                            {
                              name: "artwork",
                              edit: MediaUpdateType.Edit,
                              value: notification.extraInfo.artList
                            }
                          ]
                        });
                      }
                    }

                    emit("uploadComplete", {
                      notificationId: notification.id
                    });
                  }

                  activeID = "";
                })
                .catch(() => {
                  navNotifications.editNotification(activeID, {
                    note: "Failed: " + newNotitifications[0].note,
                    failed: true
                  });
                  activeID = "";
                });
            }
          } else if (newNotitifications[0].operation == NavOperationType.Download) {
            if (newNotitifications[0].extraInfo?.id) {
              // decoding here because cordova file transfer double encodes encoded filenames
              // breaking ability to load them later, can remove later if using different library
              const fileName = decodeURI(newNotitifications[0].url.split("/").slice(-1)[0]);

              const fileTransferObject = new FileTransferObject();
              fileTransferObject.onProgress((event) => {
                navNotifications.editNotification(activeID, {
                  loaded: event.loaded,
                  total: event.total
                });
              });

              let downloadUrl = newNotitifications[0].url.replace($storageUrl, "");

              if (downloadUrl === decodeURI(downloadUrl)) downloadUrl = encodeURI(downloadUrl);

              fileTransferObject
                .download(
                  `${$storageUrl}${downloadUrl}`,
                  `cdvfile://localhost/persistent/${fileName}`,
                  true
                )
                .then(() => {
                  database.addStorageMedia(newNotitifications[0].extraInfo.id, fileName);

                  navNotifications.editNotification(activeID, {
                    completed: true
                  });
                  activeID = "";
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
                on:click={() => navNotifications.removeNavNotification(notification.id)}
                >close</IconButton
              >
            </div>
          {:else}
            <LinearProgress progress={notification.loaded / notification.total} />
          {/if}
        </div>
      </div>
    </Item>
  {/each}
</List>
{#if $navNotifications.length === 0}
  <div style="display:flex;">
    <p>No notifications</p>
    <IconButton class="material-icons" on:click={() => notificationDrawerOpen.set(false)}
      >close</IconButton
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
