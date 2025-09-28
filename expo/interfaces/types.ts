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
  id: string;
  metadata: {
    name: string;
    value: any;
  }[];
  rating: number;
  name: string;
  tags: string[];
  parents: {
    parent: {
      id: string;
      mediaType: number;
      name: string;
    };
    order: string;
  }[];
  mediaType: number;
  bookmarks: { note: string; time: number }[];
  artwork: string[];
  description: string;
  smart: boolean | null;
  localLocation: string | null;
};

export type MediaQueueType = {
  collectionId: string;
  mediaIdx: number;
  mediaItems: MediaItemType[];
};

export type PlaylistItemType = {
  id: string;
  name: string;
  mediaType: number;
  smart: boolean | null;
};

export type DBMediaItemType = {
  id: string;
  name: string;
  smart: boolean | null;
  mediaType: number;
  rating: number;
  description: string;
  metadata: unknown;
  bookmarks: {
    note: string;
    time: number;
  }[];
  tags: {
    tag: {
      tag: string;
    };
  }[];
  artwork: { artwork: { artwork: string } }[];
  parents: {
    order: string | null;
    parent: { id: string; mediaType: number; name: string };
  }[];
  localLocation: string | null;
};

export const NotificationOperationType = {
  Download: 0,
  Upload: 1
};

export type NotificationType = {
  id: string;
  url: string;
  file: File | null;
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

export type AuthMutationData = {
  auth: User;
};

export type AuthMutationVars = {
  authInput: AuthInput;
};

export type RegisterInput = {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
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

export type GetMediaByTypeQueryData = {
  getMediaByType: MediaItemType[];
};

export type GetMediaByTypeQueryVars = {
  mediaType: MediaType[];
  limit?: number;
  offset?: number;
};

export type AddPlayMutationData = {
  addPlay: MediaItemType;
};

export type AddPlayMutationVars = {
  mediaID: string;
};

export type GetSearchResultsQueryData = {
  search: MediaItemType[];
};

export type GetSearchResultsQueryVars = {
  query: string;
  limit: number;
  offset: number;
  youtube?: boolean;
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
