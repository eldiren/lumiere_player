import { DocumentNode } from "graphql";

export const IDUnknown = "000000000000000000000000";
export const IDLibrary = "000000000000000000000001";
export const IDAlbums = "000000000000000000000002";
export const IDQuickPlay = "000000000000000000000003";
export const IDTrash = "000000000000000000000004";

export const Role = {
  ADMIN: 0,
  READ: 1,
  EDIT: 2
};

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
} as const;

export type MediaType = (typeof MediaType)[keyof typeof MediaType];

export const RepeatModeType = {
  REPEAT_NONE: 0,
  REPEAT_TRACK: 1,
  REPEAT_QUEUE: 2
};

export const CollectionPositionType = {
  Front: 0,
  Back: 1
} as const;

export type MediaItemType = {
  _id: string;
  mediaType: MediaType;
  parents: {
    parent: MediaItemType;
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
};

export type MediaInput = {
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
};

export type MediaQueueType = {
  collectionId: string;
  mediaIdx: number;
  mediaItems: MediaItemType[];
};

export type MediaMutationItem = {
  _id: string;
  query: DocumentNode;
  vars: any;
};

export type PlaylistItemType = {
  _id: string;
  name: string;
  mediaType: MediaType;
  smart?: boolean;
};

export const NotificationOperationType = {
  Download: 0,
  Upload: 1
};

export type NotificationType = {
  id: string;
  url: string;
  file: File | null;
  // Uploads picked on device carry a local file:// uri instead of a web File.
  fileUri?: string;
  mimeType?: string;
  note: string;
  operation: number;
  extraInfo?: any;
  completed: boolean;
  failed: boolean;
  total: number;
  loaded: number;
};

export const MediaUpdateType = {
  Unchanged: -1,
  Add: 0,
  Edit: 1,
  Delete: 2
} as const;

export type MediaUpdateType = (typeof MediaUpdateType)[keyof typeof MediaUpdateType];

export type MediaUpdateInput = {
  name: string;
  value: any;
  edit: number;
};

export type MediaArt = {
  fileName: string;
  file: File | null;
  fileData: string;
  edit: MediaUpdateType;
};

export type AuthInput = {
  username?: string;
  email?: string;
  phonenum?: string;
  password: string;
};

export type User = {
  _id: string;
  email: string;
  username: string;
  profileimg: string;
  createdAt: Date;
  updatedAt: Date;
  isAdmin: boolean;
  followers: User[];
  following: User[];
};

export type RegisterInput = {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
};

export type LocalPlaylist = {
  _id: string;
  name: string;
  items: string[];
};

export type AuthMutationData = {
  auth: User;
};

export type AuthMutationVars = {
  authInput: AuthInput;
};

export type RegisterMutationData = {
  register: User;
};

export type RegisterMutationVars = {
  registerInput: RegisterInput;
};

export type GetPlaylistMediaData = {
  getPlaylistMedia: MediaItemType[];
};

export type GetPlaylistMediaVars = {
  playlist: Playlist;
  limit: number;
  mediaID: string;
};

export type GetMediaQueryData = {
  getMedia: MediaItemType;
};

export type GetMediaQueryVars = {
  mediaID: string;
};

export type GetMediaByTypeQueryData = {
  getMediaByType: MediaItemType[];
};

export type GetMediaByTypeQueryVars = {
  mediaType: MediaType[];
  limit?: number;
  offset?: number;
};

export type GetSearchResultsQueryData = {
  search: MediaItemType[];
};

export type GetSearchResultsQueryVars = {
  query: string;
  limit: number;
  offset: number;
  youtube?: boolean;
  adult?: boolean;
};

export type UpdateMediaMutationData = {
  updateMedia: MediaItemType[];
};

export type UpdateMediaMutationVars = {
  mediaID: string[];
  updates: MediaUpdateInput[];
};

export type CreateMediaUrlsMutationData = {
  createMediaUrls: string[];
};

export type CreateMediaUrlsMutationVars = {
  fileNames: string[];
};

export type CreateArtUrlsMutationData = {
  createArtUrls: string[];
};

export type CreateArtUrlsMutationVars = {
  fileNames: string[];
};

export type AddBookmarkMutationData = {
  addBookmark: MediaItemType;
};

export type AddBookmarkMutationVars = {
  mediaID: string;
  time: number;
  note: string;
  ytID?: string;
};

export type AddPlayMutationData = {
  addPlay: MediaItemType;
};

export type AddPlayMutationVars = {
  mediaID: string;
  listenBrainzToken?: string;
};

export type RemoveBookmarkMutationData = {
  removeBookmark: MediaItemType;
};

export type RemoveBookmarkMutationVars = {
  mediaID: string;
  time: number;
};

export type AddPlaylistMutationData = {
  addPlaylist: MediaItemType;
};

export type AddPlaylistMutationVars = {
  name: string;
  type: number;
};

export type AddMediaMutationData = {
  addMedia: MediaItemType[];
};

export type AddMediaMutationVars = {
  media: MediaInput[];
};

export type AddToCollectionMutationData = {
  addToCollection: MediaItemType[];
};

export type AddToCollectionMutationVars = {
  mediaID: string[];
  collectionID: string;
  position: number;
};

export type DeleteCollectionMutationData = {
  deleteCollection: MediaItemType[];
};

export type DeleteCollectionMutationVars = {
  mediaID: string[];
  collectionID: string;
};

export type ReorderPlaylistMutationData = {
  reorderPlaylist: MediaItemType;
};

export type ReorderPlaylistMutationVars = {
  playlist: Playlist;
  mediaID: string;
  destinationOrder: string;
  after: boolean;
};

export type ReorderQuickPlayVars = {
  mediaID: string;
  destinationIdx: number;
  after: boolean;
};

export type ChangeRatingMutationData = {
  changeRating: MediaItemType;
};

export type ChangeRatingMutationVars = {
  mediaID: string;
  rating: number;
};

export type DeleteMediaMutationData = {
  deleteMedia: MediaItemType[];
};

export type DeleteMediaMutationVars = {
  mediaID: string[];
  // When true the server also deletes everything nested under any selected
  // album/collection/playlist, rather than only detaching it.
  deleteChildren?: boolean;
};

export type GetDeletedMediaData = {
  getDeletedMedia: MediaItemType[];
};

export type RestoreMediaVars = {
  mediaID: string[];
};

export type RestoreMediaData = {
  restoreMedia: MediaItemType[];
};

export type EmptyTrashData = {
  emptyTrash: number;
};

export type QuickAddVars = {
  mediaID: string[];
};

export interface SetPermissionsMutationData {
  setPermissions: MediaItemType[];
}

export interface SetPermissionsMutationVars {
  principleID: string;
  mediaID: string[];
  recursive: boolean;
  roles: number[];
}

export interface GetUsersData {
  getUsers: User[];
}
