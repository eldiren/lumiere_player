import React, { useEffect } from "react";
import { useClient, useMutation } from "urql";
import { Add, Delete } from "@mui/icons-material";
import { WithContext as ReactTags } from "react-tag-input";

import {
  addToCollectionMutation,
  deleteCollectionMutation,
  updateMediaMutation,
} from "../graphql";

import {
  AddToCollectionMutationData,
  AddToCollectionMutationVars,
  DeleteCollectionMutationData,
  DeleteCollectionMutationVars,
  MediaUpdateInput,
  MediaUpdateType,
  CollectionPositionType,
  UpdateMediaMutationData,
  UpdateMediaMutationVars,
  Media,
} from "../interfaces/media";

import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  styled,
  TextField,
  Typography,
} from "@mui/material";
import { editMedia, getCollections } from "../utils/state";

interface ContainerProps {
  collections: Media[];
  open: boolean;
  close: () => void;
}

const MarginContainer = styled("div")(() => ({
  margin: "10px 0px",
}));

const FlexRowContainer = styled("div")(() => ({
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
}));

const AppMediaEditDialog: React.FC<ContainerProps> = ({
  collections,
  open,
  close,
}) => {
  const client = useClient();

  const [, updateMedia] = useMutation<
    UpdateMediaMutationData,
    UpdateMediaMutationVars
  >(updateMediaMutation);
  const [, addToCollection] = useMutation<
    AddToCollectionMutationData,
    AddToCollectionMutationVars
  >(addToCollectionMutation);
  const [, deleteCollection] = useMutation<
    DeleteCollectionMutationData,
    DeleteCollectionMutationVars
  >(deleteCollectionMutation);
  const [formValues, setFormValues] = React.useState<MediaUpdateInput[]>([]);
  const [collectionSelect, setCollectionSelect] = React.useState("");
  const [collectionPosition, setCollectionPosition] = React.useState(0);
  const [newMetadataName, setNewMetadataName] = React.useState("");
  const [, setCollectionChange] = React.useState(false);

  React.useEffect(() => {
    getCollections(client);
  }, []);

  const handleInputChange = (e: any) => {
    const { name, value } = e.target;

    let nData = formValues.slice();
    const dataIdx = nData.findIndex((d) => d.name === name);

    if (dataIdx > -1) {
      nData[dataIdx].value = value;
    } else {
      const mMeta = editMedia.value[0].metadata
        .filter((m) => m.name === name)
        .pop();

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
      const mMeta = editMedia.value[0].metadata
        .filter((m) => m.name === name)
        .pop();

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

  const handleArrayInputDrag = (e: {
    target: { name: string; value: any };
  }) => {
    const { name, value } = e.target;

    let nData = formValues.slice();
    const dataIdx = nData.findIndex((d) => d.name === name);

    if (dataIdx > -1) {
      nData[dataIdx].value.splice(value.currPos, 1);
      nData[dataIdx].value.splice(value.newPos, 0, value.tag.text);
      if (nData[dataIdx].edit !== MediaUpdateType.Add)
        nData[dataIdx].edit = MediaUpdateType.Edit;
    } else {
      let nVal: string[] = [];
      const mTags = editMedia.value[0].metadata.filter((m) => m.name === name);

      if (name === "tags") {
        nVal = editMedia.value[0].tags.slice();
        nVal.splice(value.currPos, 1);
        nVal.splice(value.newPos, 0, value.tag.text);
      } else {
        nVal = mTags[0].value.slice();
        nVal.splice(value.currPos, 1);
        nVal.splice(value.newPos, 0, value.tag.text);
      }

      nData.push({
        name,
        value: nVal,
        edit: MediaUpdateType.Edit,
      });
    }

    setFormValues(nData);
  };

  const handleArrayInputDelete = (e: {
    target: { name: string; value: any };
  }) => {
    const { name, value } = e.target;

    let nData = formValues.slice();
    const dataIdx = nData.findIndex((d) => d.name === name);

    if (dataIdx > -1) {
      nData[dataIdx].value = nData[dataIdx].value.filter(
        (_tag: string, index: number) => index !== value
      );
      if (nData[dataIdx].edit !== MediaUpdateType.Add)
        nData[dataIdx].edit = MediaUpdateType.Edit;
    } else {
      const mTags = editMedia.value[0].metadata.filter((m) => m.name === name);
      let nVal: string[] = [];
      if (name === "tags")
        nVal = editMedia.value[0].tags.filter((_tag, index) => index !== value);
      else
        nVal = mTags[0].value.filter(
          (_tag: string, index: number) => index !== value
        );

      nData.push({
        name,
        value: nVal,
        edit: MediaUpdateType.Edit,
      });
    }

    setFormValues(nData);
  };

  const handleArrayInputAddition = (e: {
    target: { name: string; value: any };
  }) => {
    const { name, value } = e.target;

    let nData = formValues.slice();
    const dataIdx = nData.findIndex((d) => d.name === name);

    if (dataIdx > -1) {
      nData[dataIdx].value.push(value.text);
      if (nData[dataIdx].edit !== MediaUpdateType.Add)
        nData[dataIdx].edit = MediaUpdateType.Edit;
    } else {
      const mTags = editMedia.value[0].metadata.filter((m) => m.name === name);
      let nVal = [];
      if (name === "tags") nVal = [...editMedia.value[0].tags, value.text];
      else nVal = [...mTags[0].value, value.text];

      nData.push({
        name,
        value: nVal,
        edit: MediaUpdateType.Edit,
      });
    }

    setFormValues(nData);
  };

  const getFormValue = (n: string): { name: string; value: any } => {
    const dataIdx = formValues.findIndex((d) => d.name === n);
    let metadata: { name: string; value: any } = { name: "", value: "" };

    if (dataIdx > -1) {
      metadata = {
        name: formValues[dataIdx].name,
        value: Array.isArray(formValues[dataIdx].value)
          ? formValues[dataIdx].value.map((e: any) => ({ id: e, text: e }))
          : formValues[dataIdx].value,
      };
    } else {
      switch (n) {
        case "name":
          metadata = { name: n, value: editMedia.value[0].name };
          break;
        case "tags":
          metadata = {
            name: n,
            value: editMedia.value[0].tags.map((tag) => ({
              id: tag,
              text: tag,
            })),
          };
          break;
        default:
          const mMeta = editMedia.value[0].metadata
            .filter((m) => m.name === n)
            .pop();

          if (mMeta)
            metadata = {
              name: mMeta.name,
              value: Array.isArray(mMeta.value)
                ? mMeta.value.map((e: any) => ({
                    id: e,
                    text: e,
                  }))
                : mMeta.value,
            };
          break;
      }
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

  const handleCollectionAdd = () => {
    addToCollection({
      collectionID: collectionSelect,
      mediaID: editMedia.value.map((m) => m._id),
      position: collectionPosition,
    }).then((res) => {
      if (res.data) {
        editMedia.value[0].parents = res.data.addToCollection[0].parents;
        setCollectionChange((current) => !current);
      }
    });
  };

  const handleCollectionDelete = (id: string) => {
    deleteCollection({
      mediaID: editMedia.value.map((m) => m._id),
      collectionID: id,
    }).then((res) => {
      if (res.data) {
        editMedia.value[0].parents = res.data.deleteCollection[0].parents;
        setCollectionChange((current) => !current);
      }
    });
  };

  const editSubmit = () => {
    updateMedia({
      mediaID: editMedia.value.map((m) => m._id),
      updates: formValues,
    }).then((res) => {
      if (res.data) {
        editMedia.value[0] = res.data.updateMedia[0];
        setFormValues([]);
      }
    });
  };

  const handleClose = () => {
    setFormValues([]);
    close();
  };

  return (
    <Dialog open={open} onClose={handleClose}>
      <DialogTitle>Editing {editMedia.value[0].name}</DialogTitle>
      <DialogContent>
        <Divider />
        <MarginContainer>
          <Typography variant="h5">Collections</Typography>
          {editMedia.value[0].parents.length > 0 ? (
            editMedia.value[0].parents.map((p) => (
              <FlexRowContainer>
                <Typography>{p.parent.name}</Typography>
                <IconButton
                  onClick={() => handleCollectionDelete(p.parent._id)}
                >
                  <Delete />
                </IconButton>
              </FlexRowContainer>
            ))
          ) : (
            <Typography>Not in a Collection</Typography>
          )}
        </MarginContainer>
        <Divider />
        <MarginContainer>
          <Typography variant="h5">Add to Collection</Typography>
          <FlexRowContainer>
            <FormControl style={{ width: "60%" }} size="small">
              <InputLabel id="collection">Collection</InputLabel>
              <Select
                labelId="collection"
                id="collectionSelect"
                value={collectionSelect}
                label="Collection"
                onChange={(e) => setCollectionSelect(e.target.value)}
              >
                {collections.map((c) => (
                  <MenuItem value={c._id}>{c.name}</MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl size="small" style={{ paddingLeft: "10px" }}>
              <InputLabel id="collectionPosition">Position</InputLabel>
              <Select
                labelId="collectionPosition"
                id="collectionPosition"
                value={collectionPosition}
                label="Position"
                autoWidth
                onChange={(e) => setCollectionPosition(Number(e.target.value))}
              >
                <MenuItem value={CollectionPositionType.Front}>Front</MenuItem>
                <MenuItem value={CollectionPositionType.Back}>Back</MenuItem>
              </Select>
            </FormControl>
            <IconButton onClick={handleCollectionAdd}>
              <Add />
            </IconButton>
          </FlexRowContainer>
        </MarginContainer>
        <Divider />
        <form style={{ padding: "20px" }} noValidate>
          <TextField
            fullWidth
            name="name"
            label="Name"
            value={getFormValue("name").value}
            onChange={handleInputChange}
          />
          <Typography>Tags</Typography>
          <ReactTags
            tags={getFormValue("tags").value}
            delimiters={[118, 13]}
            handleDelete={(i) =>
              handleArrayInputDelete({ target: { name: "tags", value: i } })
            }
            handleAddition={(tag) =>
              handleArrayInputAddition({ target: { name: "tags", value: tag } })
            }
            handleDrag={(tag, currPos, newPos) =>
              handleArrayInputDrag({
                target: {
                  name: "tags",
                  value: { tag, currPos, newPos },
                },
              })
            }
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
                  target: {
                    name:
                      newMetadataName.charAt(0) === "@"
                        ? newMetadataName.substring(1)
                        : newMetadataName,
                    value: newMetadataName.charAt(0) === "@" ? [] : "",
                  },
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
                  {Array.isArray(m.value) ? (
                    <>
                      {" "}
                      <Typography
                        style={{
                          color: "#dededec7",
                          fontSize: "1rem",
                          fontWeight: "400",
                          lineHeight: "1.4375em",
                          letterSpacing: "0.00938em",
                          transform: "translate(-10px, 0px) scale(0.75)",
                        }}
                      >
                        {m.name}
                      </Typography>
                      <ReactTags
                        tags={getFormValue(m.name).value}
                        delimiters={[118, 13]}
                        handleDelete={(i) =>
                          handleArrayInputDelete({
                            target: { name: m.name, value: i },
                          })
                        }
                        handleAddition={(tag) =>
                          handleArrayInputAddition({
                            target: { name: m.name, value: tag },
                          })
                        }
                        handleDrag={(tag, currPos, newPos) =>
                          handleArrayInputDrag({
                            target: {
                              name: m.name,
                              value: { tag, currPos, newPos },
                            },
                          })
                        }
                        inputFieldPosition="bottom"
                        autocomplete
                      />
                    </>
                  ) : (
                    <TextField
                      fullWidth
                      name={m.name}
                      label={m.name}
                      value={m.value}
                      onChange={handleInputChange}
                    />
                  )}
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
            {editMedia.value[0].metadata.map((m, i) => {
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
                  {Array.isArray(m.value) ? (
                    <>
                      {" "}
                      <Typography
                        style={{
                          color: "#dededec7",
                          fontSize: "1rem",
                          fontWeight: "400",
                          lineHeight: "1.4375em",
                          letterSpacing: "0.00938em",
                          transform: "translate(-10px, 0px) scale(0.75)",
                        }}
                      >
                        {m.name}
                      </Typography>
                      <ReactTags
                        tags={getFormValue(m.name).value}
                        delimiters={[118, 13]}
                        handleDelete={(i) =>
                          handleArrayInputDelete({
                            target: { name: m.name, value: i },
                          })
                        }
                        handleAddition={(tag) =>
                          handleArrayInputAddition({
                            target: { name: m.name, value: tag },
                          })
                        }
                        handleDrag={(tag, currPos, newPos) =>
                          handleArrayInputDrag({
                            target: {
                              name: m.name,
                              value: { tag, currPos, newPos },
                            },
                          })
                        }
                        inputFieldPosition="bottom"
                        autocomplete
                      />
                    </>
                  ) : (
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
                  )}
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
