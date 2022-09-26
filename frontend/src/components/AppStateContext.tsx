import React, { useContext } from "react";
import { v4 as uuid } from "uuid";
import AppNotification from "./AppNotification";
import { NavNotification } from "../interfaces/navnotification";

import {
  toggleNextMedia,
  togglePrevMedia,
  currentMedia,
} from "../utils/state";

const NavNotificationStateContext = React.createContext({
  navNotifications: [] as JSX.Element[],
  addNavNotification: (n: NavNotification) => {},
  removeNavNotification: (nId: string) => {},
});

export const useNavNotificationState = () => {
  return useContext(NavNotificationStateContext);
};

export const AppStateProvider = ({ children }: any) => {
  const [navNotifications, setNavNotifications] = React.useState<JSX.Element[]>(
    []
  );

  const addNavNotification = (n: NavNotification) => {
    setNavNotifications([
      ...navNotifications,
      <AppNotification {...n} id={uuid()} remove={removeNavNotification} />,
    ]);
  };

  const removeNavNotification = (nId: string) => {
    setNavNotifications(navNotifications.filter((n) => n.props.id !== nId));
  };

  if (typeof window.api !== "undefined") {
    const { onOpenFile } = window.api;

    onOpenFile((data) => {
      currentMedia.value = data;
    });
  }

  React.useEffect(() => {
    togglePrevMedia.value = false;
    toggleNextMedia.value = false;
  }, [currentMedia.value]);

  return (
    <NavNotificationStateContext.Provider
      value={{
        navNotifications,
        addNavNotification,
        removeNavNotification,
      }}
    >
      {children}
    </NavNotificationStateContext.Provider>
  );
};
