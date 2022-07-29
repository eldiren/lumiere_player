import React from "react";
import axios from "axios";
import { Typography, LinearProgress, styled } from "@mui/material";
import { Directory, Filesystem } from "@capacitor/filesystem";
import write_blob from "capacitor-blob-writer";
import { useDatabaseState } from "./DatabaseStateContext";
import { useQuery } from "urql";
import { getMediaQuery } from "../graphql";
import { GetMediaQueryData } from "../interfaces/media";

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
  const { addLocalMedia } = useDatabaseState();
  const [newMedia, setNewMedia] = React.useState("");
  const [operationInfo, setOperationInfo] = React.useState({
    progress: 0,
    completed: false,
    total: 0,
    loaded: 0,
  });

  const [{ data }] = useQuery<GetMediaQueryData>({
    query: getMediaQuery,
    variables: { mediaID: newMedia },
    pause: newMedia === "",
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
    } else if (operation == NavOperationType.Download) {
      if (extraInfo?.id) {
        const fileName = url.split("/").slice(-1)[0];

        Filesystem.stat({
          path: fileName,
          directory: Directory.Documents,
        })
          .then(() => {
            addLocalMedia(extraInfo.id, fileName);
            setNewMedia(extraInfo.id);
            remove(id);
          })
          .catch((err) => {
            axios
              .get(url, {
                responseType: "blob",
                onDownloadProgress: (progressEvent: ProgressEvent) => {
                  const { loaded, total } = progressEvent;

                  setOperationInfo({
                    progress: Math.floor((loaded * 100) / total),
                    loaded,
                    total,
                    completed: false,
                  });
                },
              })
              .then(async (response) => {
                const completeWrite = () => {
                  addLocalMedia(extraInfo.id, fileName);
                  setNewMedia(extraInfo.id);

                  setTimeout(() => {
                    setOperationInfo((info) => ({ ...info, completed: true }));
                    remove(id);
                  }, 4000);
                };

                await write_blob({
                  path: fileName,
                  blob: response.data,
                  fast_mode: true,
                  directory: Directory.Documents,
                  on_fallback(err) {
                    console.log(`Hit fallback: ${err}`);

                    completeWrite();
                  },
                });

                completeWrite();
              })
              .catch((error) => {
                console.log(error);
              });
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
