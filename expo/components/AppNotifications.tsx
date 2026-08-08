import axios, { type AxiosProgressEvent } from "axios";
import { MediaUpdateType, NotificationOperationType, NotificationType } from "@/interfaces/types";
import { View, FlatList, Text } from "react-native";
import { useEffect, useRef } from "react";
import { File, UploadType } from "expo-file-system";
import { useAppProvider } from "./AppProvider";
import { useStore } from "@/components/AppStore";
import { ensureParentDir, localFile, localRelPath } from "@/utils";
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
    if (notifications.length > 0) {
      if (notifications.find((n) => n.id === activeID.current)?.completed) activeID.current = "";

      if (!activeID.current) {
        const newNotitifications = notifications.filter((n) => !n.completed && !n.failed);
        if (newNotitifications.length > 0) {
          activeID.current = newNotitifications[0].id;

          if (newNotitifications[0].operation == NotificationOperationType.Upload) {
            if (newNotitifications[0].fileUri) {
              // Files picked on device are read off disk and PUT straight to the
              // presigned URL; only the web build ever has a real File to hand to axios.
              const upload = new File(newNotitifications[0].fileUri).createUploadTask(
                newNotitifications[0].url,
                {
                  httpMethod: "PUT",
                  uploadType: UploadType.BINARY_CONTENT,
                  headers: newNotitifications[0].mimeType
                    ? { "Content-Type": newNotitifications[0].mimeType }
                    : undefined,
                  onProgress: ({ bytesSent, totalBytes }) => {
                    editNotification(activeID.current, {
                      loaded: bytesSent,
                      total: totalBytes
                    });
                  }
                }
              );

              upload
                .uploadAsync()
                .then((res) => {
                  if (res.status >= 400) throw new Error(`Upload failed: ${res.status}`);

                  editNotification(activeID.current, { completed: true });
                  finishUpload(newNotitifications[0]);
                  activeID.current = "";
                })
                .catch(() => {
                  editNotification(activeID.current, {
                    note: "Failed: " + newNotitifications[0].note,
                    failed: true
                  });
                  activeID.current = "";
                });
            } else if (newNotitifications[0].file) {
              axios
                .put(newNotitifications[0].url, newNotitifications[0].file, {
                  headers: { "Content-Type": newNotitifications[0].file.type },
                  onUploadProgress: (progressEvent: AxiosProgressEvent) => {
                    const { loaded, total } = progressEvent;
                    editNotification(activeID.current, {
                      loaded,
                      total
                    });
                  }
                })
                .then(() => {
                  editNotification(activeID.current, {
                    completed: true
                  });
                  finishUpload(newNotitifications[0]);
                  activeID.current = "";
                })
                .catch(() => {
                  editNotification(activeID.current, {
                    note: "Failed: " + newNotitifications[0].note,
                    failed: true
                  });
                  activeID.current = "";
                });
            } else {
              // Nothing to send — drop it rather than leaving the queue pinned to it.
              editNotification(activeID.current, {
                note: "Failed: " + newNotitifications[0].note,
                failed: true
              });
              activeID.current = "";
            }
          } else if (newNotitifications[0].operation == NotificationOperationType.Download) {
            if (newNotitifications[0].extraInfo?.id) {
              // Mirror the server's path layout under `media/` and append the media id
              // (e.g. media/Artist/Album/track-<id>.mp3). Only the RELATIVE path is
              // persisted (see localMedia.ts) so it survives container-UUID rotation.
              const relPath = localRelPath(
                newNotitifications[0].url,
                newNotitifications[0].extraInfo.id
              );

              if (!relPath) {
                editNotification(activeID.current, {
                  note: "Failed: " + newNotitifications[0].note,
                  failed: true
                });
                activeID.current = "";
                return;
              }

              ensureParentDir(relPath);
              const destination = localFile(relPath);
              // createDownloadTask is not idempotent; clear any prior download first.
              if (destination.exists) destination.delete();

              const downloadTask = File.createDownloadTask(newNotitifications[0].url, destination, {
                onProgress: ({ bytesWritten, totalBytes }) => {
                  editNotification(activeID.current, {
                    loaded: bytesWritten,
                    total: totalBytes
                  });
                }
              });

              downloadTask
                .downloadAsync()
                .then(() => {
                  addStorageMedia(newNotitifications[0].extraInfo.id, relPath);

                  editNotification(activeID.current, {
                    completed: true
                  });
                  activeID.current = "";
                })
                .catch((err) => {
                  console.log("download error: ", err);
                  editNotification(activeID.current, {
                    note: "Failed: " + newNotitifications[0].note,
                    failed: true
                  });
                });
            }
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
