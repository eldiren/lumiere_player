import { useState } from "react";
import { NotificationType } from "@/interfaces/types";

export const useNotifications = () => {
  const [notifications, setNotifications] = useState<NotificationType[]>([]);

  const addNotification = (n: NotificationType) => {
    setNotifications((existingData) => [...existingData, n]);
  };

  const removeNotification = (nId: string) => {
    setNotifications((existingData) => existingData.filter((n) => n.id !== nId));
  };

  // Puts a failed transfer back in the queue: clearing `failed` makes
  // AppNotifications pick it up again as pending work.
  const retryNotification = (nId: string) => {
    setNotifications((existingData) =>
      existingData.map((n) =>
        n.id !== nId ? n : { ...n, failed: false, completed: false, loaded: 0 }
      )
    );
  };

  const editNotification = (activeID: string, edits: any) => {
    setNotifications((existingData) => {
      let newData = existingData.map((n) => (n.id !== activeID ? n : { ...n, ...edits }));

      return newData;
    });
  };

  return {
    addNotification,
    editNotification,
    removeNotification,
    retryNotification,
    notifications,
    setNotifications
  };
};
