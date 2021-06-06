import { Media } from './media';

export interface Playlist {
  id: string;
  name: string;
  tracks: Media[];
}
