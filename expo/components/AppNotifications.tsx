import axios, { type AxiosProgressEvent } from "axios";
import { MediaUpdateType, NotificationOperationType, NotificationType } from "@/interfaces/types";
import { View, FlatList, Text } from "react-native";
import { useEffect, useRef } from "react";
import { File, UploadType } from "expo-file-system";
import { useAppProvider } from "./AppProvider";
import { useStore } from "@/components/AppStore";
import { ensureParentDir, localFile, localRelPath, storageAuthHeaders } from "@/utils";
import NotificationItem from "./AppNotificationItem";

const AppNotification: React.FC = () => {
  const { addStorageMedia, updateMedia } = useStore();
  const {
    notificationManager: { notifications, editNotification }
  } = useAppProvider();
  const activeID = useRef("");

  // Artwork is only pointed at the new file once it is actually in the bucket, so
  // the media update happens here rather than at pick time (same as the web client).
  const finishUpload = (notification: NotificationType) => {
    if (notification.extraInfo?.update === "artwork" && notification.extraInfo.id)
      updateMedia({
        mediaID: notification.extraInfo.id,
        updates: [
          {
            name: "artwork",
            edit: MediaUpdateType.Edit,
            value: notification.extraInfo.artList
          }
        ]
      });
  };

  useEffect(() => {
    // A transfer that ends — however it ends — has to release the queue, and only
    // the transfer still holding it may do so: a late callback from an abandoned
    // one must not clear the slot out from under whatever started after it.
    const releaseActive = (nId: string) => {
      if (activeID.current === nId) activeID.current = "";
    };

    // Leave `note` alone — the drawer renders the failed state, and a retry would
    // otherwise keep stacking "Failed:" onto the name. Releasing the queue here is
    // what keeps the remaining transfers going after one of them fails.
    const failNotification = (nId: string) => {
      editNotification(nId, { failed: true });
      releaseActive(nId);
    };

    if (notifications.length > 0) {
      const active = notifications.find((n) => n.id === activeID.current);
      // Done, failed, or dismissed by the user — either way the slot is free.
      if (!active || active.completed || active.failed) activeID.current = "";

      if (!activeID.current) {
        const newNotitifications = notifications.filter((n) => !n.completed && !n.failed);
        if (newNotitifications.length > 0) {
          const notification = newNotitifications[0];
          // Hold the id locally: every callback below belongs to THIS transfer, even
          // if the queue has already moved on by the time it fires.
          const nId = notification.id;
          activeID.current = nId;

          if (notification.operation === NotificationOperationType.Upload) {
            if (notification.fileUri) {
              // Files picked on device are read off disk and PUT straight to the
              // presigned URL; only the web build ever has a real File to hand to axios.
              const upload = new File(notification.fileUri).createUploadTask(notification.url, {
                httpMethod: "PUT",
                uploadType: UploadType.BINARY_CONTENT,
                headers: notification.mimeType
                  ? { "Content-Type": notification.mimeType }
                  : undefined,
                onProgress: ({ bytesSent, totalBytes }) => {
                  editNotification(nId, {
                    loaded: bytesSent,
                    total: totalBytes
                  });
                }
              });

              upload
                .uploadAsync()
                .then((res) => {
                  if (res.status >= 400) throw new Error(`Upload failed: ${res.status}`);

                  editNotification(nId, { completed: true });
                  finishUpload(notification);
                  releaseActive(nId);
                })
                .catch(() => failNotification(nId));
            } else if (notification.file) {
              axios
                .put(notification.url, notification.file, {
                  headers: { "Content-Type": notification.file.type },
                  onUploadProgress: (progressEvent: AxiosProgressEvent) => {
                    const { loaded, total } = progressEvent;
                    editNotification(nId, {
                      loaded,
                      total
                    });
                  }
                })
                .then(() => {
                  editNotification(nId, {
                    completed: true
                  });
                  finishUpload(notification);
                  releaseActive(nId);
                })
                .catch(() => failNotification(nId));
            } else {
              // Nothing to send — drop it rather than leaving the queue pinned to it.
              failNotification(nId);
            }
          } else if (notification.operation == NotificationOperationType.Download) {
            if (notification.extraInfo?.id) {
              // Mirror the server's path layout under `media/` and append the media id
              // (e.g. media/Artist/Album/track-<id>.mp3). Only the RELATIVE path is
              // persisted (see localMedia.ts) so it survives container-UUID rotation.
              const relPath = localRelPath(notification.url, notification.extraInfo.id);

              if (!relPath) {
                failNotification(nId);
                return;
              }

              ensureParentDir(relPath);
              const destination = localFile(relPath);
              // createDownloadTask is not idempotent; clear any prior download first.
              // This also clears the partial file left behind by a failed attempt,
              // so a retry starts clean.
              if (destination.exists) destination.delete();

              const downloadTask = File.createDownloadTask(notification.url, destination, {
                headers: storageAuthHeaders(notification.url),
                onProgress: ({ bytesWritten, totalBytes }) => {
                  editNotification(nId, {
                    loaded: bytesWritten,
                    total: totalBytes
                  });
                }
              });

              downloadTask
                .downloadAsync()
                .then(() => {
                  addStorageMedia(notification.extraInfo.id, relPath);

                  editNotification(nId, {
                    completed: true
                  });
                  releaseActive(nId);
                })
                .catch((err) => {
                  console.log("download error: ", err);
                  failNotification(nId);
                });
            } else {
              // No media to attach the file to — fail it so the queue moves on.
              failNotification(nId);
            }
          } else {
            // Unknown operation: nothing can run it, so don't let it block the queue.
            failNotification(nId);
          }
        }
      }
    }
  }, [activeID, notifications]);

  return (
    <FlatList
      className="p-4"
      contentInsetAdjustmentBehavior="automatic"
      data={notifications}
      initialNumToRender={10}
      renderItem={({ item }) => <NotificationItem notification={item} />}
      ListEmptyComponent={
        <View className="flex flex-1 items-center justify-center">
          <Text className="text-2xl text-zinc-800 dark:text-zinc-200">No notifications</Text>
        </View>
      }
    />
  );
};

export default AppNotification;
