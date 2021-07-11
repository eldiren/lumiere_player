import { Media } from './media';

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
