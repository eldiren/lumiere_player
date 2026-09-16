<script lang="ts">
  import axios, { type AxiosProgressEvent } from "axios";
  import { NavOperationType } from "../interfaces/navnotification";
  import { MediaListStore, navNotifications, storageUrl } from "./AppStore.svelte";
  import { serverRelPath } from "../utils/localFile";
  import { emit } from "../utils/eventBus";
  import { MediaUpdateType } from "../interfaces/media";

  interface Props {
    children?: import("svelte").Snippet;
  }

  let { children }: Props = $props();
  let activeID = $state("");

  if (typeof window.api !== "undefined") {
    window.api.onDownloadProgress((data) => {
      navNotifications.editNotification(data.id, {
        loaded: data.loaded,
        total: data.total
      });
    });
  }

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
          } else if (newNotitifications[0].operation == NavOperationType.Download) {
            const rawUrl = newNotitifications[0].url;

            // `location` is the relative path used for the on-disk target; the same
            // helper resolves it at play time, so the two always agree.
            const location = serverRelPath(rawUrl, $storageUrl);

            // `fetchUrl` is the percent-encoded form used to request the file.
            let fetchUrl = rawUrl;
            if (fetchUrl === decodeURI(fetchUrl)) fetchUrl = encodeURI(fetchUrl);

            if (typeof window.api !== "undefined") {
              const mediaID = newNotitifications[0].extraInfo?.id;

              window.api
                .invokeDownloadMedia({ id: activeID, url: fetchUrl, location })
                .then((localPath) => {
                  // Point the media at its local copy so playback uses the file
                  // on disk via the lofile protocol instead of the remote URL.
                  if (mediaID && localPath) MediaListStore.addStorageMedia(mediaID, localPath);

                  navNotifications.editNotification(activeID, { completed: true });
                  activeID = "";
                })
                .catch(() => {
                  // Leave `note` alone — the drawer renders the failed state, and a
                  // retry would otherwise keep stacking "Failed:" onto the name.
                  navNotifications.editNotification(activeID, { failed: true });
                  activeID = "";
                });
            } else {
              // Web has no local media directory; fall back to a browser download.
              const link = document.createElement("a");
              link.href = fetchUrl;
              link.download = newNotitifications[0].url.split("/").slice(-1)[0];
              document.body.appendChild(link);
              link.click();
              link.remove();
              navNotifications.editNotification(activeID, { completed: true });
              activeID = "";
            }
          }
        }
      }
    }
  });
</script>

{@render children?.()}
