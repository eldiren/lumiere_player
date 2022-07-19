import React from "react";
import axios from "axios";
import { Typography, LinearProgress, styled } from "@mui/material";

import {
  NavNotificationComponent,
  NavOperationType,
} from "../interfaces/navnotification";

const NotificationContentContainer = styled("div")(() => ({
  display: "flex",
  flexDirection: "column",
  backgroundColor: "#555555",
  padding: "5px",
  width: "100%",
}));

const NotificationTitle = styled(Typography)(() => ({
  width: "30vw",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textAlign: "center",
}));

const AppNotification: React.FC<NavNotificationComponent> = ({
  id,
  url,
  file,
  operation,
  note,
  remove,
  extraInfo,
}) => {
  const [operationInfo, setOperationInfo] = React.useState({
    progress: 0,
    completed: false,
    total: 0,
    loaded: 0,
  });

  React.useEffect(() => {
    if (operation == NavOperationType.Upload) {
      if (file) {
        axios
          .put(url, file, {
            headers: { "Content-Type": file.type },
            onUploadProgress: (progressEvent: ProgressEvent) => {
              const { loaded, total } = progressEvent;

              setOperationInfo({
                progress: Math.floor((loaded * 100) / total),
                loaded,
                total,
                completed: false,
              });
            },
          })
          .then(() => {
            setTimeout(() => {
              setOperationInfo((info) => ({ ...info, completed: true }));
              remove(id);
            }, 4000);
          })
          .catch(() => {
            setTimeout(() => {
              setOperationInfo((info) => ({
                ...info,
                note: "Failed: " + note,
              }));
              remove(id);
            }, 4000);
          });
      }
    }
  }, []);

  return (
    <NotificationContentContainer>
      <NotificationTitle>{note}</NotificationTitle>
      <LinearProgress variant="determinate" value={operationInfo.progress} />
    </NotificationContentContainer>
  );
};

export default AppNotification;
