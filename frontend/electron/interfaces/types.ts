export enum MediaType {
  AudioTrack = 0,
  VideoTrack,
  Playlist,
  Album,
  Collection,
  YouTube
}

export const MediaAddType = {
  New: 0,
  Sync: 1
} as const;

export type MediaAddType = (typeof MediaAddType)[keyof typeof MediaAddType];

export type Media = {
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

export type ytdplVideoInfo = {
  id: string;
  title: string;
  formats: {
    format_id: string;
    format_note: string;
    ext: string;
    protocol: string;
    acodec: string;
    vcodec: string;
    url: string;
    width: number;
    height: number;
    fps: number;
    rows: number;
    columns: number;
    fragments: {
      url: string;
      duration: number;
    }[];
    audio_ext: string;
    video_ext: string;
    vbr: number;
    abr: number;
    tbr: number | null;
    resolution: string;
    aspect_ratio: 1.78;
    filesize_approx: number | null;
    http_headers: {
      "User-Agent": string;
      Accept: string;
      "Accept-Language": string;
      "Sec-Fetch-Mode": string;
    };
    format: string;
  }[];
  thumbnails: {
    url: string;
    preference: number;
    id: string;
  };
  thumbnail: string;
  description: string;
  channel_id: string;
  channel_url: string;
  duration: number;
  view_count: number;
  average_rating: null;
  age_limit: number;
  webpage_url: string;
  categories: string[];
  tags: string[];
  playable_in_embed: boolean;
  live_status: string;
  media_type: string;
  release_timestamp: string | null;
  _format_sort_fields: string[];
  automatic_captions: {
    [key: string]: {
      ext: string;
      url: string;
      name: string;
      __yt_dlp_client: string;
    }[];
  }[];
  subtitles: {};
  comment_count: number;
  chapters:
    | {
        start_time: number;
        end_time: number;
        title: string;
      }[]
    | null;
  heatmap: string | null;
  like_count: number;
  channel: string;
  channel_follower_count: number;
  uploader: string;
  uploader_id: string;
  uploader_url: string;
  upload_date: string;
  timestamp: number;
  availability: string;
  original_url: string;
  webpage_url_basename: string;
  webpage_url_domain: string;
  extractor: string;
  extractor_key: string;
  playlist: string | null;
  playlist_index: string | null;
  display_id: string;
  fulltitle: string;
  duration_string: string;
  release_year: string | null;
  is_live: false;
  was_live: false;
  requested_subtitles: string | null;
  _has_drm: string | null;
  epoch: number;
  requested_formats: {
    asr: string | null;
    filesize: number;
    format_id: string;
    format_note: string;
    source_preference: number;
    fps: number;
    audio_channels: string | null;
    height: number;
    quality: number;
    has_drm: number;
    tbr: number;
    filesize_approx: number;
    url: string;
    width: number;
    language: string | null;
    language_preference: number;
    preference: string | null;
    ext: string;
    vcodec: string;
    acodec: string;
    dynamic_range: string;
    container: string;
    downloader_options: {
      http_chunk_size: number;
    };
    protocol: string;
    video_ext: string;
    audio_ext: string;
    abr: number;
    vbr: number;
    resolution: string;
    aspect_ratio: number;
    http_headers: {
      "User-Agent": string;
      Accept: string;
      "Accept-Language": string;
      "Sec-Fetch-Mode": string;
    };
    format: string;
  }[];
  format: string;
  format_id: string;
  ext: string;
  protocol: string;
  language: string;
  format_note: string;
  filesize_approx: number;
  tbr: number;
  width: number;
  height: number;
  resolution: string;
  fps: number;
  dynamic_range: string;
  vcodec: string;
  vbr: number;
  stretched_ratio: string | null;
  aspect_ratio: number;
  acodec: string;
  abr: number;
  asr: number;
  audio_channels: number;
  _filename: string;
  filename: string;
  _type: "video" | undefined;
  _version: {
    version: string;
    current_git_head: string | null;
    release_git_head: string;
    repository: string;
  };
};

export type ytdlpPlaylistInfo = {
  id: string;
  title: string;
  availability: string | null;
  channel_follower_count: number | null;
  description: string;
  tags: string[];
  thumbnails: {
    url: string;
    preference: number;
    id: string;
  }[];
  modified_date: string;
  view_count: number;
  playlist_count: number;
  channel: string;
  channel_id: string;
  uploader_id: string;
  uploader: string;
  channel_url: string;
  uploader_url: string;
  _type: "playlist";
  entries: ytdplVideoInfo[];
  extractor_key: string;
  extractor: string;
  webpage_url: string;
  original_url: string;
  webpage_url_basename: string;
  webpage_url_domain: string;
  release_year: string | null;
  epoch: number;
  __files_to_move: {};
  _version: {
    version: string;
    current_git_head: string | null;
    release_git_head: string;
    repository: string;
  };
};

export type ytdplStatus = {
  status: string;
  downloaded_bytes: number;
  total_bytes: number;
  tmpfilename: string;
  filename: string;
  eta: number;
  speed: number;
  elapsed: number;
  ctx_id: string | null;
  _eta_str: string;
  _speed_str: string;
  _percent: number;
  _percent_str: string;
  _total_bytes_str: string;
  _total_bytes_estimate_str: string;
  _downloaded_bytes_str: string;
  _elapsed_str: string;
  _default_template: string;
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
  smart: false,
  smartQuery: "",
  description: "",
  artwork: []
};
