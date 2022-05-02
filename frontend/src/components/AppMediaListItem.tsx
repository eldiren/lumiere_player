import React from "react";
import { ArrowDownward, Help, Info } from "@mui/icons-material";
import { Media, MediaType } from "../interfaces/media";
import { useMediaState } from "./AppStateContext";
import { usePlaylistState } from "./AppPlaylistContext";

import {
  Avatar,
  IconButton,
  ListItemButton,
  ListItemAvatar,
  ListItemText,
  Rating,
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
  openInfo: (item: Media[]) => void;
  ratingChange: (mediaID: string, rating: number) => void;
  showSelect: boolean;
  selected: boolean;
  onSelect: () => void;
}

const AppMediaListItem: React.FC<ContainerProps> = ({
  innerRef = null,
  media,
  ratingChange,
  openInfo,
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
        <>
          <IconButton onClick={() => openInfo([media])}>
            <Info />
          </IconButton>
          <Rating
            name={`mediaRating${media.id}`}
            precision={0.5}
            value={(media.rating / 100) * 5}
            onChange={(e: any, nval: any) => {
              ratingChange(media.id, (nval / 5) * 100);
            }}
          />
        </>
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
                offset: 0,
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
