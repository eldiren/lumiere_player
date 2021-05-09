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

export const emptyTrack:Track = {
  size: 0,
  totalTime: 0,
  tracknumber: 1,
  trackCount: 1,
  year: 2021,
  dateModified: new Date(),
  dateAdded: new Date(),
  bitRate: 24,
  sampleRate: 44100,
  playCount: 0,
  playDate: '',
  rating: 5,
  albumRating: 5,
  albumRatingComputed: '',
  artworkCount: 1,
  trackType: "",
  fileFolderCount: 0,
  libraryFolderCount: 0,
  name: "Test 01",
  artist: "Test Artist",
  albumArtist: "Test Artist",
  album: "Test Album",
  genre: 'Pop',
  kind: '',
  location: ''
}