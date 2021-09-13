export interface Media {
  id: string;
  size: number;
  totalTime: number;
  mediaNumber: number;
  mediaCount: number;
  year: number;
  dateModified: Date;
  dateAdded: Date;
  bitRate: number;
  sampleRate: number;
  playCount: number;
  playDate: Date;
  rating: number;
  albumRating: number;
  artworkCount: number;
  name: string;
  artist: string;
  albumArtist: string;
  album: string;
  genre: string;
  kind: string;
  location: string;
  [key: string]: any;
}

export interface MediaInput {
  size: number;
  totalTime: number;
  mediaNumber: number;
  mediaCount: number;
  year: number;
  bitRate: number;
  sampleRate: number;
  artworkCount: number;
  name: string;
  artist: string;
  albumArtist: string;
  album: string;
  genre: string;
  kind: string;
  location: string;
  rating: number;
  mediaType: string;
}

export const emptyMedia: Media = {
  id: '',
  size: 0,
  totalTime: 0,
  mediaNumber: 0,
  mediaCount: 0,
  year: 2021,
  dateModified: new Date(),
  dateAdded: new Date(),
  bitRate: 24,
  sampleRate: 44100,
  playCount: 0,
  playDate: new Date(),
  rating: 0,
  albumRating: 0,
  artworkCount: 1,
  name: '',
  artist: '',
  albumArtist: '',
  album: '',
  genre: '',
  kind: '',
  location: '',
};
