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
  playDate: string;
  rating: number;
  albumRating: number;
  albumRatingComputed: string;
  artworkCount: number;
  mediaType: string;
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

export const emptyMedia:Media = {
  id: "",
  size: 0,
  totalTime: 0,
  mediaNumber: 1,
  mediaCount: 1,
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
  mediaType: "",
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
