import axios, { type AxiosProgressEvent } from "axios";
import { NotificationOperationType } from "@/interfaces/types";
import { View, FlatList, Text } from "react-native";
import { useEffect, useRef } from "react";
import { File, Paths } from "expo-file-system";
import { useAppProvider } from "./AppProvider";
import { useStore } from "@/components/AppStore";
import NotificationItem from "./AppNotificationItem";

const AppNotification: React.FC = () => {
  const { addStorageMedia } = useStore();
  const {
    notificationManager: { notifications, editNotification }
  } = useAppProvider();
  const activeID = useRef("");

  useEffect(() => {
    if (notifications.length > 0) {
      if (notifications.find((n) => n.id === activeID.current)?.completed) activeID.current = "";

      if (!activeID.current) {
        const newNotitifications = notifications.filter((n) => !n.completed && !n.failed);
        if (newNotitifications.length > 0) {
          activeID.current = newNotitifications[0].id;

          if (newNotitifications[0].operation == NotificationOperationType.Upload) {
            if (newNotitifications[0].file) {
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
                  activeID.current = "";
                })
                .catch(() => {
                  editNotification(activeID.current, {
                    note: "Failed: " + newNotitifications[0].note,
                    failed: true
                  });
                  activeID.current = "";
                });
            }
          } else if (newNotitifications[0].operation == NotificationOperationType.Download) {
            if (newNotitifications[0].extraInfo?.id) {
              const extension = newNotitifications[0].url.split(".").pop()?.split(/\#|\?/)[0];

              const destination = new File(
                Paths.document,
                newNotitifications[0].extraInfo.id + "." + extension
              );
              // createDownloadTask is not idempotent; clear any prior download first.
              if (destination.exists) destination.delete();

              const downloadTask = File.createDownloadTask(
                newNotitifications[0].url,
                destination,
                {
                  onProgress: ({ bytesWritten, totalBytes }) => {
                    editNotification(activeID.current, {
                      loaded: bytesWritten,
                      total: totalBytes
                    });
                  }
                }
              );

              downloadTask
                .downloadAsync()
                .then((file) => {
                  addStorageMedia(newNotitifications[0].extraInfo.id, file?.uri ?? destination.uri);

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
