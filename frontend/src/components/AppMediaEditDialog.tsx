import React from "react";
import { useMutation } from "@apollo/client";
import { Add, Delete } from "@mui/icons-material";
import { WithContext as ReactTags } from "react-tag-input";

import { updateMediaMutation } from "../graphql";

import {
  Media,
  MediaUpdateInput,
  MediaUpdateType,
  UpdateMediaMutationData,
  UpdateMediaMutationVars,
} from "../interfaces/media";

import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  styled,
  TextField,
  Typography,
} from "@mui/material";

interface ContainerProps {
  media: Media[];
  open: boolean;
  close: () => void;
}

const AppMediaEditDialog: React.FC<ContainerProps> = ({
  media,
  open,
  close,
}) => {
  const [updateMedia] = useMutation<
    UpdateMediaMutationData,
    UpdateMediaMutationVars
  >(updateMediaMutation);

  const [formValues, setFormValues] = React.useState<MediaUpdateInput[]>([]);
  const [newMetadataName, setNewMetadataName] = React.useState("");

  const handleInputChange = (e: any) => {
    const { name, value } = e.target;

    let nData = formValues.slice();
    const dataIdx = nData.findIndex((d) => d.name === name);

    if (dataIdx > -1) {
      nData[dataIdx].value = value;
    } else {
      const mMeta = media[0].metadata.filter((m) => m.name === name).pop();

      nData.push({
        name,
        value,
        edit:
          mMeta || ["name", "tags"].includes(name)
            ? MediaUpdateType.Edit
            : MediaUpdateType.Add,
      });

      if (!mMeta) setNewMetadataName("");
    }

    setFormValues(nData);
  };

  const handleInputDelete = (e: any) => {
    const { name } = e.target;

    let nData = formValues.slice();
    const dataIdx = nData.findIndex((d) => d.name === name);

    if (dataIdx > -1) {
      if (nData[dataIdx].edit === MediaUpdateType.Add)
        nData = nData.filter((d) => d.name !== name);
      else nData[dataIdx].edit = MediaUpdateType.Delete;
    } else {
      const mMeta = media[0].metadata.filter((m) => m.name === name).pop();

      if (mMeta) {
        nData.push({
          name: mMeta.name,
          value: mMeta.value,
          edit: MediaUpdateType.Delete,
        });
      }
    }

    setFormValues(nData);
  };

  const editSubmit = () => {
    updateMedia({
      variables: {
        mediaID: media.map((m) => m.id),
        updates: formValues,
      },
    });
  };

  const handleTagDelete = (i: number) => {
    let nData = formValues.slice();
    const dataIdx = nData.findIndex((d) => d.name === "tags");

    if (dataIdx > -1) {
      nData[dataIdx].value = nData[dataIdx].value.filter(
        (_tag: string, index: number) => index !== i
      );
      nData[dataIdx].edit = MediaUpdateType.Edit;
    } else {
      nData.push({
        name: "tags",
        value: media[0].tags.filter((_tag, index) => index !== i),
        edit: MediaUpdateType.Edit,
      });
    }

    setFormValues(nData);
  };

  const handleTagAddition = (tag: { id: string; text: string }) => {
    let nData = formValues.slice();
    const dataIdx = nData.findIndex((d) => d.name === "tags");

    if (dataIdx > -1) {
      nData[dataIdx].value.push(tag.text);
      nData[dataIdx].edit = MediaUpdateType.Edit;
    } else {
      nData.push({
        name: "tags",
        value: [...media[0].tags, tag.text],
        edit: MediaUpdateType.Edit,
      });
    }

    setFormValues(nData);
  };

  const handleTagDrag = (
    tag: { id: string; text: string },
    currPos: number,
    newPos: number
  ) => {
    let nData = formValues.slice();
    const dataIdx = nData.findIndex((d) => d.name === "tags");

    if (dataIdx > -1) {
      nData[dataIdx].value.splice(currPos, 1);
      nData[dataIdx].value.splice(newPos, 0, tag.text);
      nData[dataIdx].edit = MediaUpdateType.Edit;
    } else {
      const newTags = media[0].tags.slice();
      newTags.splice(currPos, 1);
      newTags.splice(newPos, 0, tag.text);

      nData.push({
        name: "tags",
        value: newTags,
        edit: MediaUpdateType.Edit,
      });
    }

    setFormValues(nData);
  };

  const getTags = () => {
    const dataIdx = formValues.findIndex((d) => d.name === "tags");
    return dataIdx > -1
      ? formValues[dataIdx].value.map((tag: string) => ({
          id: tag,
          text: tag,
        }))
      : media[0].tags.map((tag) => ({ id: tag, text: tag }));
  };

  const getFormValue = (n: string): { name: string; value: any } => {
    const dataIdx = formValues.findIndex((d) => d.name === n);
    let metadata = { name: "", value: "" };

    if (dataIdx > -1) {
      metadata = {
        name: formValues[dataIdx].name,
        value: formValues[dataIdx].value,
      };
    } else {
      const mMeta = media[0].metadata.filter((m) => m.name === n).pop();

      if (mMeta) metadata = mMeta;
    }

    return metadata;
  };

  const checkMetadataEditType = (n: string, editType: number) => {
    const dataIdx = formValues.findIndex((d) => d.name === n);

    if (dataIdx > -1) {
      if (formValues[dataIdx].edit === editType) return true;
    }

    return false;
  };

  const handleClose = () => {
    setFormValues([]);
    close();
  };
  return (
    <Dialog open={open} onClose={handleClose}>
      <DialogTitle>Editing {media[0].name}</DialogTitle>
      <DialogContent>
        <form style={{ padding: "20px" }} noValidate>
          <TextField
            fullWidth
            name="name"
            label="Name"
            value={
              formValues.filter((n) => n.name === "name").length
                ? formValues.filter((n) => n.name === "name")[0].value
                : media[0].name
            }
            onChange={handleInputChange}
          />
          <Typography>Tags</Typography>
          <ReactTags
            tags={getTags()}
            delimiters={[118, 13]}
            handleDelete={handleTagDelete}
            handleAddition={handleTagAddition}
            handleDrag={handleTagDrag}
            inputFieldPosition="bottom"
            autocomplete
          />
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: "5px",
            }}
          >
            <Typography style={{ marginTop: "15px" }}>Metadata</Typography>
            <TextField
              label="New Field"
              value={newMetadataName}
              onChange={(e) => setNewMetadataName(e.target.value)}
            />
            <IconButton
              onClick={() =>
                handleInputChange({
                  target: { name: newMetadataName, value: "" },
                })
              }
            >
              <Add />
            </IconButton>
          </div>
          <div style={{ paddingLeft: "10px" }}>
            {formValues
              .filter(
                (m) =>
                  !["name", "tags"].includes(m.name) &&
                  m.edit === MediaUpdateType.Add
              )
              .map((m) => (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: "5px",
                  }}
                  key={m.name}
                >
                  <TextField
                    key={m.name}
                    fullWidth
                    name={m.name}
                    label={m.name}
                    value={m.value}
                    onChange={handleInputChange}
                  />
                  <IconButton
                    onClick={() =>
                      handleInputDelete({
                        target: { name: m.name, value: "" },
                      })
                    }
                  >
                    <Delete />
                  </IconButton>
                </div>
              ))}
            {media[0].metadata.map((m, i) => {
              const frozenMeta = [
                "location",
                "playDate",
                "playCount",
                "size",
                "totalTime",
                "kind",
              ];
              return (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: "5px",
                    textDecoration:
                      formValues.filter(
                        (v) =>
                          m.name === v.name && v.edit === MediaUpdateType.Delete
                      ).length > 0
                        ? "line-through"
                        : "none",
                  }}
                  key={m.name}
                >
                  <TextField
                    key={m.name}
                    disabled={frozenMeta.includes(m.name)}
                    color={
                      checkMetadataEditType(m.name, MediaUpdateType.Edit)
                        ? "info"
                        : "primary"
                    }
                    fullWidth
                    name={m.name}
                    label={m.name}
                    value={getFormValue(m.name).value}
                    onChange={handleInputChange}
                  />
                  {frozenMeta.includes(m.name) ? null : (
                    <IconButton
                      onClick={() =>
                        handleInputDelete({
                          target: { name: m.name, value: "" },
                        })
                      }
                    >
                      <Delete />
                    </IconButton>
                  )}
                </div>
              );
            })}
          </div>
          <Button variant="contained" color="primary" onClick={editSubmit}>
            Update
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default AppMediaEditDialog;
