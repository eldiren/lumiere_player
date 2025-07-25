export const IDUnknown = "000000000000000000000000";
export const IDLibrary = "000000000000000000000001";
export const IDAlbums = "000000000000000000000002";
export const IDQuickPlay = "000000000000000000000003";

export type Playlist = {
  id: string;
  name: string;
  mediaType: number;
};

export type UserType = {
  _id: string;
  email: string;
  username: string;
  profileimg: string;
  createdAt: Date;
  updatedAt: Date;
  isAdmin: boolean;
};

export const MediaType = {
  TRACK: 0,
  VIDEO: 1,
  PLAYLIST: 2,
  ALBUM: 3,
  COLLECTION: 4,
  YOUTUBE: 5
};

export type MediaItemType = {
  id: string;
  metadata: {
    name: string;
    value: any;
  }[];
  rating: number;
  name: string;
  tags: string[];
  parents: {
    parent: string;
    ancestors: string[];
    order: string;
  }[];
  mediaType: number;
  bookmarks: { note: string; time: number }[];
  artwork: string[];
  description: string;
  smart: boolean | null;
  local: boolean;
};

export type PlaylistItemType = {
  id: string;
  name: string;
  mediaType: number;
  smart: boolean | null;
};
