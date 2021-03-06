export interface Track {
  size: number;
  totalTime: number;
  tracknumber: number;
  trackCount: number;
  year: number;
  dateModified: Date;
  dateAdded: Date;
  bitRate: number;
  sampleRate: number;
  playCount: number;
  playDate: string;
  rating: number;
  albumRating: number;
  albumRatingComputed: string;
  artworkCount: number;
  trackType: string;
  fileFolderCount: number;
  libraryFolderCount: number;
  name: string;
  artist: string;
  albumArtist: string;
  album: string;
  genre: string;
  kind: string;
  location: string;
}

export interface TracksState {
  data: Track[];
  loaded: boolean;
  loading: boolean;
  hasError: boolean;
  errors: any;
};