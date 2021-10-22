import React from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  TextField,
} from "@material-ui/core";
import { emptyMedia, Media } from "../interfaces/media";
import { PlaylistItem } from "../interfaces/playlist";

interface ContainerProps {
  media: PlaylistItem;
  open: boolean;
  close: () => void;
}

const AppMediaEditDialog: React.FC<ContainerProps> = ({
  media,
  open,
  close,
}) => {
  const [formValues, setFormValues] = React.useState<Media>(emptyMedia);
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
  });

  React.useEffect(() => {
    if (open)
      setFormValues(media.item)
  }, [open]);

  function handleInputChange(e: any) {
    const { name, value } = e.target;
    setFormValues({
      ...formValues,
      [name]: value,
    });
  }

  function editSubmit() {}

  return (
    <Dialog open={open} onClose={close}>
      <DialogTitle>Editing {media.item.name}</DialogTitle>
      <DialogContent>
        <form style={{ padding: "20px" }} noValidate>
          <h2 style={{ visibility: "hidden" }}>Edit Media Form</h2>
          <TextField
            error={validationErrors.name ? true : false}
            fullWidth
            name="name"
            label="Name"
            helperText={validationErrors.name}
            value={formValues.name}
            onChange={handleInputChange}
          />
          <TextField
            error={validationErrors.mediaNumber ? true : false}
            fullWidth
            name="mediaNumber"
            label="Track Number"
            helperText={validationErrors.mediaNumber}
            value={formValues.mediaNumber}
            onChange={handleInputChange}
          />
          <TextField
            error={validationErrors.mediaCount ? true : false}
            fullWidth
            name="mediaCount"
            label="Track Count"
            helperText={validationErrors.mediaCount}
            value={formValues.mediaCount}
            onChange={handleInputChange}
          />
          <TextField
            error={validationErrors.year ? true : false}
            fullWidth
            name="year"
            label="Year"
            helperText={validationErrors.year}
            value={formValues.year}
            onChange={handleInputChange}
          />
          <TextField
            error={validationErrors.artist ? true : false}
            fullWidth
            name="artist"
            label="Artist"
            helperText={validationErrors.artist}
            value={formValues.artist}
            onChange={handleInputChange}
          />
          <TextField
            error={validationErrors.albumArtist ? true : false}
            fullWidth
            name="albumArtist"
            label="Album Artist"
            helperText={validationErrors.albumArtist}
            value={formValues.albumArtist}
            onChange={handleInputChange}
          />
          <TextField
            error={validationErrors.album ? true : false}
            fullWidth
            name="album"
            label="Album"
            helperText={validationErrors.album}
            value={formValues.album}
            onChange={handleInputChange}
          />
          <TextField
            error={validationErrors.genre ? true : false}
            fullWidth
            name="genre"
            label="Genre"
            helperText={validationErrors.genre}
            value={formValues.genre}
            onChange={handleInputChange}
          />
          <Button variant="contained" color="primary" onClick={editSubmit}>
            Update
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};
export default AppMediaEditDialog;
