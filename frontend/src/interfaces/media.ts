export interface Media {
  id: string;
  mediaType: number;
  parents: {
    id: string;
    order: number;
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
  [key: string]: any;
}

export interface MediaInput {
  name: string;
  parents: {
    id: string;
    order: number;
  }[];
  rating: number;
  mediaType: number;
  metadata: {
    name: string;
    value: any;
  }[];
  tags: string[];
}

export const emptyMedia: Media = {
  id: '',
  mediaType: 0,
  dateModified: new Date(),
  dateAdded: new Date(),
  name: '',
  rating: 0,
  tags: [],
  metadata: [],
  parents: [],
  bookmarks: []
};
