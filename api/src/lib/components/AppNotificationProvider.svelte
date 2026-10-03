<script lang="ts">
  import axios, { type AxiosProgressEvent } from "axios";
  import { NavOperationType } from "$lib/interfaces/navnotification";
  import { MediaListStore, navNotifications } from "$lib/stores/app.svelte";
  import { emit } from "$lib/client/eventBus";
  import { MediaUpdateType } from "$lib/interfaces/media";

  interface Props {
    children?: import("svelte").Snippet;
  }

  let { children }: Props = $props();
  let activeID = $state("");

  $effect(() => {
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
                        MediaListStore.updateMedia({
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
                    } else if (
                      "update" in notification.extraInfo &&
                      notification.extraInfo.update === "subtitle"
                    ) {
                      // The file is in the bucket now; point the media at it. The stored
                      // path is bucket-relative — the API prefixes it with STORAGE_URL on read.
                      MediaListStore.updateMedia({
                        mediaID: notification.extraInfo.id,
                        updates: [
                          {
                            name: "subtitle",
                            edit: MediaUpdateType.Edit,
                            value: notification.extraInfo.subtitle
                          }
                        ]
                      });
                    }

                    emit("uploadComplete", {
                      notificationId: notification.id
                    });
                    activeID = "";
                  }
                })
                .catch(() => {
                  // Leave `note` alone — the drawer renders the failed state, and a
                  // retry would otherwise keep stacking "Failed:" onto the name.
                  navNotifications.editNotification(activeID, { failed: true });
                  activeID = "";
                });
            }
          }
        }
      }
    }
  });
</script>

{@render children?.()}
