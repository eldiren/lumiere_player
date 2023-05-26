export enum MediaType {
  AudioTrack = 0,
  VideoTrack,
  Playlist,
  Album,
  Collection,
  YouTube,
}

export enum MediaAddType {
  New = 0,
  Sync,
}

export interface Media {
  _id: string;
  mediaType: MediaType;
  parents: {
    parent: Media;
    ancestors: string[];
    order: string;
  }[];
  dateModified: Date;
  dateAdded: Date;
  rating: number;
  name: string;
  tags: string[];
  metadata: {
    name: string;
    value: any;
  }[];
  bookmarks: {
    note: string;
    time: number;
  }[];
  smart?: boolean;
  smartQuery?: string;
  artwork: string[];
  description: string;
  localLocation?: string;
  [key: string]: any;
}

export interface MediaInput {
  name: string;
  mediaType: number;
  dateModified: Date;
  dateAdded: Date;
  rating: number;
  metadata: { name: string; value: any }[];
  tags: string[];
  bookmarks: { note: string; time: number }[];
  artwork: string[];
  description: string;
}

export const emptyMedia: Media = {
  _id: "",
  mediaType: MediaType.AudioTrack,
  dateModified: new Date(),
  dateAdded: new Date(),
  name: "",
  rating: 0,
  tags: [],
  metadata: [],
  parents: [],
  bookmarks: [],
  smart: false,
  smartQuery: "",
  description: "",
  artwork: [],
};
