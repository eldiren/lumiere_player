import { type DocumentNode } from "graphql";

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
} as const;

export type MediaUpdateType = (typeof MediaUpdateType)[keyof typeof MediaUpdateType];

export const CollectionPositionType = {
  Front: 0,
  Back: 1
} as const;

export const MediaAddType = {
  New: 0,
  Sync: 1
} as const;

export type MediaAddType = (typeof MediaAddType)[keyof typeof MediaAddType];

export type MediaArt = {
  fileName: string;
  file: File | null;
  fileData: string;
  edit: MediaUpdateType;
};

// A single smart-playlist rule. `operation` is "match" | "sort" | "limit":
//  - match: field + criteria.op (regex|eq|ne|gt|lt|range) + criteria.value
//  - limit: criteria.op holds the unit (items|minutes|hours|MB|GB), value the amount
//  - sort:  "selected by" — criteria.op "random", or field + criteria.value (1 | -1)
export type SmartQueryRule = {
  operation: "match" | "sort" | "limit";
  field: string;
  criteria: {
    op: string;
    value: any;
  };
};

export type Playlist = {
  id: string;
  name: string;
  mediaType: MediaType;
};

export type PlaylistClient = {
  id: string;
  name: string;
  mediaType: MediaType;
  offsetID: string;
};

export type Media = {
  _id: string;
  mediaType: MediaType;
  parents: {
    parent: Media;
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
  smartQuery?: SmartQueryRule[];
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

export type MediaUpdateInput = {
  name: string;
  value: any;
  edit: number;
};

export type GetPlaylistMediaData = {
  getPlaylistMedia: Media[];
};

export type GetPlaylistMediaVars = {
  playlist: Playlist;
  limit: number;
  mediaID: string;
};

export type GetMediaQueryData = {
  getMedia: Media;
};

export type GetMediaQueryVars = {
  mediaID: string;
};

export type GetMediaByTypeQueryData = {
  getMediaByType: Media[];
};

export type GetMediaByTypeQueryVars = {
  mediaType: MediaType[];
  limit?: number;
  offset?: number;
};

export type GetSearchResultsQueryData = {
  search: Media[];
};

export type GetSearchResultsQueryVars = {
  query: string;
  limit: number;
  offset: number;
  youtube?: boolean;
};

export type UpdateMediaMutationData = {
  updateMedia: Media[];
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

export type ArtworkCandidate = {
  url: string;
  thumbnail: string;
  source: string;
  title: string;
  artist: string;
  size: number;
};

export type FindArtworkQueryData = {
  findArtwork: ArtworkCandidate[];
};

export type FindArtworkQueryVars = {
  album: string;
  artist?: string;
};

export type FetchArtworkQueryData = {
  fetchArtwork: string;
};

export type FetchArtworkQueryVars = {
  url: string;
};

export type CreateSubtitleUrlsMutationData = {
  createSubtitleUrls: string[];
};

export type CreateSubtitleUrlsMutationVars = {
  fileNames: string[];
};

export type AddBookmarkMutationData = {
  addBookmark: Media;
};

export type AddBookmarkMutationVars = {
  mediaID: string;
  time: number;
  note: string;
  ytID?: string;
};

export type AddPlayMutationData = {
  addPlay: Media;
};

export type AddPlayMutationVars = {
  mediaID: string;
  listenBrainzToken?: string;
};

export type RemoveBookmarkMutationData = {
  removeBookmark: Media;
};

export type RemoveBookmarkMutationVars = {
  mediaID: string;
  time: number;
};

export type UpdateBookmarkMutationData = {
  updateBookmark: Media;
};

export type UpdateBookmarkMutationVars = {
  mediaID: string;
  time: number;
  note: string;
};

export type AddPlaylistMutationData = {
  addPlaylist: Media;
};

export type AddPlaylistMutationVars = {
  name: string;
  type: number;
  smart?: boolean;
  smartQuery?: SmartQueryRule[];
};

export type UpdatePlaylistRulesMutationData = {
  updatePlaylistRules: Media;
};

export type UpdatePlaylistRulesMutationVars = {
  mediaID: string;
  smart: boolean;
  smartQuery?: SmartQueryRule[];
};

export type AddMediaMutationData = {
  addMedia: Media[];
};

export type AddMediaMutationVars = {
  media: MediaInput[];
  testRun?: boolean;
};

export type AddToCollectionMutationData = {
  addToCollection: Media[];
};

export type AddToCollectionMutationVars = {
  mediaID: string[];
  collectionID: string;
  position: number;
};

export type DeleteCollectionMutationData = {
  deleteCollection: Media[];
};

export type DeleteCollectionMutationVars = {
  mediaID: string[];
  collectionID: string;
};

export type ReorderPlaylistMutationData = {
  reorderPlaylist: Media;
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
  changeRating: Media;
};

export type ChangeRatingMutationVars = {
  mediaID: string;
  rating: number;
};

export type DeleteMediaMutationData = {
  deleteMedia: Media[];
};

export type DeleteMediaMutationVars = {
  mediaID: string[];
  // When true the server also deletes everything nested under any selected
  // album/collection/playlist, rather than only detaching it.
  deleteChildren?: boolean;
};

export type GetDeletedMediaData = {
  getDeletedMedia: Media[];
};

export type RestoreMediaVars = {
  mediaID: string[];
};

export type RestoreMediaData = {
  restoreMedia: Media[];
};

export type EmptyTrashData = {
  emptyTrash: number;
};

export type QuickAddVars = {
  mediaID: string[];
};

export type RecommendationItem = {
  media: Media;
  inLibrary: boolean;
  source: string;
};

export type Recommendations = {
  albums: RecommendationItem[];
  artists: RecommendationItem[];
  songs: RecommendationItem[];
};

export type GetRecommendationsData = {
  getRecommendations: Recommendations;
};

export type GetRecommendationsVars = {
  listenBrainzToken?: string;
  limit?: number;
};

export type LocalPlaylist = {
  _id: string;
  name: string;
  items: string[];
};

// One entry in the offline mutation queue. `op` is the registry key of the mutation to
// replay (see `offlineMutations` in AppStore) rather than its parsed GraphQL document —
// the queue is persisted to IndexedDB, and a name survives that round-trip where an AST
// does not. `query` is only present on entries written by older builds, which stored the
// document itself; those are still replayed, then drained away.
export type MediaMutationItem = {
  _id: string;
  op?: string;
  query?: DocumentNode;
  vars: any;
  createdAt?: string;
  attempts?: number;
  lastError?: string;
  // Set once the server has rejected the entry enough times to give up on it. A parked
  // entry is skipped by the replay loop and surfaced in the failed-changes view, where the
  // user can retry it by hand or throw it away — it is never deleted behind their back.
  failed?: boolean;
  failedAt?: string;
};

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
  smartQuery: []
};

export const IDUnknown = "000000000000000000000000";
export const IDLibrary = "000000000000000000000001";
export const IDAlbums = "000000000000000000000002";
export const IDQuickPlay = "000000000000000000000003";
export const IDTrash = "000000000000000000000004";
