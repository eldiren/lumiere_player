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
    notifications,
    setNotifications
  };
};
