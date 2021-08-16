import { emptyMedia, Media } from './media';

export interface PlaylistItem {
  id: string;
  order: number;
  item: Media;
}

export interface Playlist {
  id: string;
  name: string;
  media: PlaylistItem[];
}

export const emptyPlaylistItem:PlaylistItem = {
  id: "",
  order: 0,
  item: emptyMedia
}
