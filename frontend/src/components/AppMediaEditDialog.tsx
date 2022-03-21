import React from "react";
import { useMutation } from "@apollo/client";
import { updateMediaMutation } from "../graphql";
import { Add, Delete } from "@mui/icons-material";
import { WithContext as ReactTags } from "react-tag-input";

import {
  emptyMedia,
  Media,
  UpdateMediaMutationData,
  UpdateMediaMutationVars,
} from "../interfaces/media";

import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  TextField,
  Typography,
} from "@mui/material";

interface ContainerProps {
  media: Media;
  open: boolean;
  close: () => void;
}

const AppMediaEditDialog: React.FC<ContainerProps> = ({
  media,
  open,
  close,
}) => {
  const [formValues, setFormValues] = React.useState<Media>(emptyMedia);
  const [newMetadataName, setNewMetadataName] = React.useState("");
  const [validationErrors, setValidationErrors] = React.useState({
    mediaNumber: "",
    mediaCount: "",
    year: "",
    name: "",
    artist: "",
    albumArtist: "",
    album: "",
    genre: "",
    kind: "",
    tags: "",
  });

  const [updateMedia] = useMutation<
    UpdateMediaMutationData,
    UpdateMediaMutationVars
  >(updateMediaMutation);

  React.useEffect(() => {
    if (open) setFormValues(media);
  }, [open, media]);

  const handleInputChange = (e: any) => {
    const { name, value } = e.target;
    setFormValues({
      ...formValues,
      [name]: value,
    });
  };

  const handleMetadataAdd = () => {
    setFormValues({
      ...formValues,
      metadata: [{ name: newMetadataName, value: "" }, ...formValues.metadata],
    });

    setNewMetadataName("");
  };

  const handleMetadataDelete = (i: number) => {
    const metadata = formValues.metadata.filter((tag, index) => index !== i);

    setFormValues({ ...formValues, metadata });
  };

  const handleMetadataChange = (e: any) => {
    const { name, value } = e.target;

    const metadata = formValues.metadata.slice();
    const mIdx = metadata.findIndex((m) => m.name === name);
    metadata.splice(mIdx, 1);
    metadata.splice(mIdx, 0, { name, value });
    metadata[mIdx].value = value;

    setFormValues({
      ...formValues,
      metadata,
    });
  };

  const editSubmit = () => {
    console.log(formValues.tags);
    updateMedia({
      variables: {
        mediaID: media.id,
        media: {
          mediaType: formValues.mediaType,
          metadata: formValues.metadata.map((m) => ({
            name: m.name,
            value: m.value,
          })),
          name: formValues.name,
          rating: formValues.rating,
          tags: formValues.tags,
          parents: formValues.parents.map((p) => ({
            parent: p.parent.id,
            order: p.order,
          })),
          smart: formValues.smart,
          smartQuery: formValues.smartQuery,
        },
      },
    });
  };

  const handleTagDelete = (i: number) => {
    const tags = formValues.tags.filter((tag, index) => index !== i);

    setFormValues({ ...formValues, tags });
  };

  const handleTagAddition = (tag: { id: string; text: string }) => {
    setFormValues({ ...formValues, tags: [...formValues.tags, tag.text] });
  };

  const handleTagDrag = (
    tag: { id: string; text: string },
    currPos: number,
    newPos: number
  ) => {
    const newTags = formValues.tags.slice();
    newTags.splice(currPos, 1);
    newTags.splice(newPos, 0, tag.text);
    setFormValues({ ...formValues, tags: newTags });
  };

  return (
    <Dialog open={open} onClose={close}>
      <DialogTitle>Editing {media.name}</DialogTitle>
      <DialogContent>
        <form style={{ padding: "20px" }} noValidate>
          <TextField
            error={validationErrors.name ? true : false}
            fullWidth
            name="name"
            label="Name"
            helperText={validationErrors.name}
            value={formValues.name}
            onChange={handleInputChange}
          />
          <Typography>Tags</Typography>
          <ReactTags
            tags={formValues.tags.map((tag) => ({ id: tag, text: tag }))}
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
            <IconButton onClick={handleMetadataAdd}>
              <Add />
            </IconButton>
          </div>
          <div style={{ paddingLeft: "10px" }}>
            {formValues.metadata.map((m, i) => {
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
                  }}
                >
                  <TextField
                    key={m.name}
                    disabled={frozenMeta.includes(m.name)}
                    fullWidth
                    name={m.name}
                    label={m.name}
                    value={m.value}
                    onChange={handleMetadataChange}
                  />
                  {frozenMeta.includes(m.name) ? null : (
                    <IconButton onClick={() => handleMetadataDelete(i)}>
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
