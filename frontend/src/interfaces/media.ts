import type { TypedDocumentNode } from "urql";

export const MediaType = {
  AudioTrack: 0,
  VideoTrack: 1,
  Playlist: 2,
  Album: 3,
  Collection: 4,
  YouTube: 5
} as const;

export type MediaType = (typeof MediaType)[keyof typeof MediaType];

export const MediaUpdateType = {
  Unchanged: -1,
  Add: 0,
  Edit: 1,
  Delete: 2
};

export type MediaUpdateType = (typeof MediaUpdateType)[keyof typeof MediaUpdateType];

export const CollectionPositionType = {
  Front: 0,
  Back: 1
};

export type CollectionPositionType =
  (typeof CollectionPositionType)[keyof typeof CollectionPositionType];

export const MediaAddType = {
  New: 0,
  Sync: 1
};

export type MediaAddType = (typeof MediaAddType)[keyof typeof MediaAddType];

export interface MediaArt {
  fileName: string;
  file: File | null;
  fileData: string;
  edit: MediaUpdateType;
}

export interface Playlist {
  id: string;
  name: string;
  mediaType: MediaType;
}

export interface PlaylistClient {
  id: string;
  name: string;
  mediaType: MediaType;
  offsetID: string;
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

export interface MediaUpdateInput {
  name: string;
  value: any;
  edit: number;
}

export interface GetPlaylistMediaData {
  getPlaylistMedia: Media[];
}

export interface GetPlaylistMediaVars {
  playlist: Playlist;
  limit: number;
  mediaID: string;
}

export interface GetMediaQueryData {
  getMedia: Media;
}

export interface GetMediaQueryVars {
  mediaID: string;
}

export interface GetMediaByTypeQueryData {
  getMediaByType: Media[];
}

export interface GetMediaByTypeQueryVars {
  mediaType: MediaType[];
  limit?: number;
  offset?: number;
}

export interface GetSearchResultsQueryData {
  search: Media[];
}

export interface GetSearchResultsQueryVars {
  query: string;
  limit: number;
  offset: number;
  youtube?: boolean;
}

export interface UpdateMediaMutationData {
  updateMedia: Media[];
}

export interface UpdateMediaMutationVars {
  mediaID: string[];
  updates: MediaUpdateInput[];
}

export interface CreateMediaUrlsMutationData {
  createMediaUrls: string[];
}

export interface CreateMediaUrlsMutationVars {
  fileNames: string[];
}

export interface CreateArtUrlsMutationData {
  createArtUrls: string[];
}

export interface CreateArtUrlsMutationVars {
  fileNames: string[];
}

export interface AddBookmarkMutationData {
  addBookmark: Media;
}

export interface AddBookmarkMutationVars {
  mediaID: string;
  time: number;
  note: string;
  ytID?: string;
}

export interface AddPlayMutationData {
  addPlay: Media;
}

export interface AddPlayMutationVars {
  mediaID: string;
}

export interface RemoveBookmarkMutationData {
  removeBookmark: Media;
}

export interface RemoveBookmarkMutationVars {
  mediaID: string;
  time: number;
}

export interface AddPlaylistMutationData {
  addPlaylist: Media;
}

export interface AddPlaylistMutationVars {
  name: string;
  type: number;
}

export interface AddMediaMutationData {
  addMedia: Media[];
}

export interface AddMediaMutationVars {
  media: MediaInput[];
}

export interface AddToCollectionMutationData {
  addToCollection: Media[];
}

export interface AddToCollectionMutationVars {
  mediaID: string[];
  collectionID: string;
  position: number;
}

export interface DeleteCollectionMutationData {
  deleteCollection: Media[];
}

export interface DeleteCollectionMutationVars {
  mediaID: string[];
  collectionID: string;
}

export interface ReorderPlaylistMutationData {
  reorderPlaylist: Media;
}

export interface ReorderPlaylistMutationVars {
  playlist: Playlist;
  mediaID: string;
  destinationOrder: string;
  after: boolean;
}

export interface ReorderQuickPlayVars {
  mediaID: string;
  destinationIdx: number;
  after: boolean;
}

export interface ChangeRatingMutationData {
  changeRating: Media;
}

export interface ChangeRatingMutationVars {
  mediaID: string;
  rating: number;
}

export interface DeleteMediaMutationData {
  deleteMedia: Media[];
}

export interface DeleteMediaMutationVars {
  mediaID: string[];
}

export interface QuickAddVars {
  mediaID: string[];
}

export interface LocalPlaylist {
  _id: string;
  name: string;
  items: string[];
}

export interface MediaMutationItem {
  _id: string;
  query: TypedDocumentNode;
  vars: any;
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
  artwork: [],
  description: "",
  smart: false,
  smartQuery: ""
};

export const IDUnknown = "000000000000000000000000";
export const IDLibrary = "000000000000000000000001";
export const IDAlbums = "000000000000000000000002";
export const IDQuickPlay = "000000000000000000000003";
