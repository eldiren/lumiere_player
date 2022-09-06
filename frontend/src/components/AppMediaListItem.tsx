import React from "react";
import { Help, Menu, Storage as MUIStorage } from "@mui/icons-material";
import { emptyMedia, Media, MediaType } from "../interfaces/media";
import { useMediaState } from "./AppStateContext";
import { usePlaylistState } from "./AppPlaylistContext";
import AppMediaMenu from "./AppMediaMenu";

import {
  Avatar,
  ListItemButton,
  ListItemAvatar,
  ListItemText,
  ListItem,
  styled,
  Typography,
  ListItemIcon,
  Checkbox,
} from "@mui/material";
import AppMediaMenuButton from "./AppMediaMenuButton";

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

  return (
    <ListItem
      ref={innerRef}
      {...props}
      divider
      disablePadding
      secondaryAction={
        <div style={{ display: "flex", alignItems: "center" }}>
          {media.local ? <MUIStorage /> : null}
          <AppMediaMenuButton media={media} />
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
              getMedia(media._id);
              break;
            case MediaType.Playlist:
            case MediaType.Album:
            case MediaType.Collection:
              setPlaylist({
                id: media._id,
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
