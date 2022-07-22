import React from "react";
import { Help, Menu, Storage as MUIStorage } from "@mui/icons-material";
import { Media, MediaType } from "../interfaces/media";
import { useMediaState } from "./AppStateContext";
import { usePlaylistState } from "./AppPlaylistContext";
import AppMediaMenu from "./AppMediaMenu";
import { Storage } from "@capacitor/storage";

import {
  Avatar,
  IconButton,
  ListItemButton,
  ListItemAvatar,
  ListItemText,
  ListItem,
  styled,
  Typography,
  ListItemIcon,
  Checkbox,
} from "@mui/material";

const TrackTitle = styled(Typography)(() => ({
  width: "30vw",
  whiteSpace: "nowrap",
  overflow: "hidden",
}));

interface ContainerProps {
  innerRef?: any;
  media: Media;
  showSelect: boolean;
  selected: boolean;
  onSelect: () => void;
}

const AppMediaListItem: React.FC<ContainerProps> = ({
  innerRef = null,
  media,
  selected,
  onSelect,
  showSelect = false,
  ...props
}) => {
  const { getMedia } = useMediaState();
  const { setPlaylist } = usePlaylistState();
  const [mediaMenuOpen, setMediaMenuOpen] = React.useState(false);
  const [local, setLocal] = React.useState(false);
  const [mediaMenuAnchorEl, setMediaMenuAnchorEl] =
    React.useState<HTMLButtonElement | null>(null);

  const handleMediaMenuOpen = (event: React.MouseEvent<HTMLButtonElement>) => {
    setMediaMenuAnchorEl(event.currentTarget);
    setMediaMenuOpen(true);
  };

  const handleMediaMenuClose = () => {
    setMediaMenuAnchorEl(null);
    setMediaMenuOpen(false);
  };

  React.useEffect(() => {
    (async () => {
      const mData = await Storage.get({ key: media.id });
      if (mData.value) setLocal(true);
    })();
  }, []);

  return (
    <ListItem
      ref={innerRef}
      {...props}
      divider
      disablePadding
      secondaryAction={
        <div style={{ display: "flex", alignItems: "center" }}>
          {local ? <MUIStorage /> : null}
          <IconButton onClick={handleMediaMenuOpen}>
            <Menu />
          </IconButton>
          <AppMediaMenu
            open={mediaMenuOpen}
            media={media}
            anchorElement={mediaMenuAnchorEl}
            close={handleMediaMenuClose}
          />
        </div>
      }
    >
      {showSelect ? (
        <ListItemIcon>
          <Checkbox
            edge="start"
            checked={selected}
            onChange={onSelect}
            disableRipple
          />
        </ListItemIcon>
      ) : null}
      <ListItemButton
        onClick={() => {
          switch (media.mediaType) {
            case MediaType.AudioTrack:
            case MediaType.VideoTrack:
              getMedia(media.id);
              break;
            case MediaType.Playlist:
            case MediaType.Album:
            case MediaType.Collection:
              setPlaylist({
                id: media.id,
                name: media.name,
                mediaType: media.mediaType,
                offsetID: "",
                reset: false,
              });
              break;
          }
        }}
      >
        <ListItemAvatar>
          <Avatar variant="square">
            <Help />
          </Avatar>
        </ListItemAvatar>
        <ListItemText
          primary={<TrackTitle>{media.name}</TrackTitle>}
          secondary={media.metadata.find((e) => e.name === "artist")?.value}
        />
      </ListItemButton>
    </ListItem>
  );
};

export default AppMediaListItem;
