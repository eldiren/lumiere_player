import Loki from "lokijs";
import LokiIndexedAdapter from "lokijs/src/loki-indexed-adapter";
import { writable, get } from "svelte/store";
import type { NavNotification } from "../interfaces/navnotification";
import moment, { type MomentInput } from "moment";
import { nanoid } from "nanoid";
import type { GetUserInfoData, GetUserInfoVars } from "../interfaces/user";
import { getUserInfoQuery } from "../graphql";
import { fetchGraphQL } from "../utils/fetchGraphQL";
import { emit } from "../utils/eventBus";
import { serverRelPath } from "../utils/localFile";
import { SUBTITLE_FALLBACK_LANG, subtitleLabel, subtitleLangFromUri } from "../utils/subtitle";

import type {
  GetUsersData,
  SetPermissionsMutationData,
  SetPermissionsMutationVars,
  User
} from "../interfaces/user";

import {
  getMediaByTypeQuery,
  getMediaQuery,
  getPlaylistMediaQuery,
  reorderPlaylistMutation,
  changeRatingMutation,
  deleteMediaMutation,
  addBookmarkMutation,
  removeBookmarkMutation,
  updateBookmarkMutation,
  getUsersQuery,
  addToCollectionMutation,
  deleteCollectionMutation,
  updateMediaMutation,
  setPermissionsMutation,
  addPlayMutation,
  addPlaylistMutation,
  updatePlaylistRulesMutation,
  addMediaMutation,
  getSearchResultsQuery,
  getDeletedMediaQuery,
  restoreMediaMutation,
  emptyTrashMutation
} from "../graphql";

import toast from "svelte-french-toast";

import {
  type GetMediaByTypeQueryData,
  type GetMediaByTypeQueryVars,
  type GetMediaQueryData,
  type GetMediaQueryVars,
  emptyMedia,
  MediaType,
  type PlaylistClient,
  type GetPlaylistMediaData,
  type GetPlaylistMediaVars,
  type Media,
  type ReorderPlaylistMutationData,
  type ReorderPlaylistMutationVars,
  type LocalPlaylist,
  type ChangeRatingMutationData,
  type ChangeRatingMutationVars,
  type DeleteMediaMutationVars,
  type DeleteMediaMutationData,
  type AddBookmarkMutationData,
  type AddBookmarkMutationVars,
  type RemoveBookmarkMutationVars,
  type RemoveBookmarkMutationData,
  type UpdateBookmarkMutationVars,
  type UpdateBookmarkMutationData,
  type AddToCollectionMutationVars,
  type AddToCollectionMutationData,
  type DeleteCollectionMutationVars,
  type DeleteCollectionMutationData,
  type UpdateMediaMutationData,
  type UpdateMediaMutationVars,
  type AddPlayMutationData,
  type AddPlayMutationVars,
  type AddPlaylistMutationData,
  type AddPlaylistMutationVars,
  type UpdatePlaylistRulesMutationData,
  type UpdatePlaylistRulesMutationVars,
  type AddMediaMutationData,
  type AddMediaMutationVars,
  type GetSearchResultsQueryData,
  type GetSearchResultsQueryVars,
  MediaUpdateType,
  IDAlbums,
  IDLibrary,
  CollectionPositionType,
  IDQuickPlay,
  IDTrash,
  type QuickAddVars,
  type ReorderQuickPlayVars,
  type MediaMutationItem,
  type GetDeletedMediaData,
  type RestoreMediaVars,
  type RestoreMediaData,
  type EmptyTrashData
} from "../interfaces/media";

export const signup = writable(false);
export const forgot = writable(false);
export const fetchingUser = writable(false);
export const currentMedia = writable<Media>(emptyMedia);
export const togglePrevMedia = writable(false);
export const toggleNextMedia = writable(false);
// Playback modes. `repeatMode`: 0 = off, 1 = repeat the whole queue, 2 = repeat
// the current track. `shuffleMode` toggles randomized playback order without
// reordering the visible list; `shuffleOrder` holds the shuffled media ids the
// next/prev logic walks while shuffle is on.
export const shuffleMode = writable(false);
export const repeatMode = writable(0);
export const shuffleOrder = writable<string[]>([]);

// Fisher-Yates shuffle of a queue's ids, keeping the current track first so
// enabling shuffle mid-playback doesn't jump away from what's playing.
export const buildShuffleOrder = (items: Media[], currentId?: string): string[] => {
  const ids = items.map((m) => m._id).filter((id) => id !== currentId);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return currentId ? [currentId, ...ids] : ids;
};

export const cycleRepeatMode = () => repeatMode.update((m) => (m + 1) % 3);
export const openInfo = writable(false);
export const openPreferences = writable(false);
export const openSync = writable(false);
export const openYoutube = writable(false);
export const editMedia = writable<Media[]>([]);
export const collections = writable<Media[]>([emptyMedia]);
export const mediaListHead = writable<Media>(emptyMedia);
export const toggleFullscreen = writable(false);
export const appDrawerOpen = writable(false);
export const notificationDrawerOpen = writable(false);
export const isPlaylistEnd = writable(false);
export const dbInitialized = writable(false);
export const apiUrl = writable(localStorage.getItem("apiUrl") || "");
export const storageUrl = writable(localStorage.getItem("storageUrl") || "");
export const listenBrainzToken = writable(localStorage.getItem("listenBrainzToken") || "");
export const mediaDir = writable(localStorage.getItem("mediaDir") || "");
export const remoteAddress = writable("");
export const activeView = writable<"media" | "recommendations">("recommendations");

export const createPlayer = () => {
  let accumulatedTime = 0;
  let addedPlay = false;
  let isPlaying = false;
  // Playback-resilience state: where we were before a stall/error, whether the
  // element is currently in an error state, a position to restore after a
  // recovery reload, and a debounce timer so transient buffering doesn't toast.
  let lastTime = 0;
  let errored = false;
  let pendingSeek: number | null = null;
  let stallTimer: ReturnType<typeof setTimeout> | null = null;

  const { subscribe, set, update } = writable({
    video: document.createElement("video"),
    subtitle: document.createElement("track"),
    currentTime: 0,
    duration: 0,
    volume: 0.3,
    isPlaying: false,
    loaded: false,
    ended: false
  });

  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.playsInline = true;
  video.volume = 0.3;
  video.style.position = "relative";
  video.style.top = "0";
  video.style.left = "0";
  video.style.width = "100%";
  video.style.height = "100%";
  video.style.objectFit = "contain";

  const subtitle = document.createElement("track");
  subtitle.kind = "captions";
  // Placeholders only — setSrc() re-stamps both from the subtitle file's `_<lang>`.
  subtitle.srclang = SUBTITLE_FALLBACK_LANG;
  subtitle.label = subtitleLabel(SUBTITLE_FALLBACK_LANG);
  subtitle.default = true;
  video.appendChild(subtitle);

  // video.play() returns a promise that rejects on autoplay/network failures;
  // swallow it so it never bubbles up as an uncaught rejection.
  const safePlay = () => {
    const p = video.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  };

  const clearStallTimer = () => {
    if (stallTimer) {
      clearTimeout(stallTimer);
      stallTimer = null;
    }
  };

  // Reload the current source and resume at `time`. This is how we recover from
  // a network drop / decode error — the element won't resume from an error
  // state, so we have to re-fetch the source and seek back to where we were.
  const recover = (time: number) => {
    pendingSeek = time;
    errored = false;
    clearStallTimer();
    video.load();
  };

  const handlePlay = () => {
    // If the stream errored out (e.g. the network blipped), the normal
    // play()/pause() toggle won't restart it — reload and resume in place.
    if (errored || video.error) {
      isPlaying = true;
      recover(lastTime);
      update((v) => ({ ...v, isPlaying }));
      return;
    }

    isPlaying = !isPlaying;
    isPlaying ? safePlay() : video.pause();

    update((v) => ({
      ...v,
      isPlaying
    }));
  };

  video.onloadeddata = () => {
    accumulatedTime = 0;
    addedPlay = false;
    errored = false;

    // Restore the playhead after a recovery reload (see `recover`).
    if (pendingSeek != null) {
      try {
        video.currentTime = pendingSeek;
      } catch {
        /* seekable range not ready yet; ignore */
      }
      pendingSeek = null;
    }

    if (isPlaying) safePlay();

    update((v) => ({
      ...v,
      video,
      subtitle,
      duration: video.duration,
      loaded: true
    }));
  };

  video.ontimeupdate = () => {
    lastTime = video.currentTime;
    accumulatedTime = accumulatedTime + 0.2;
    if (!addedPlay && video.duration) {
      if (accumulatedTime > 60 || accumulatedTime > video.duration * 0.4) {
        addedPlay = true;
        accumulatedTime = 0;
        emit("addPlay", {
          mediaID: get(currentMedia)._id,
          listenBrainzToken: get(listenBrainzToken)
        });
      }
    }

    update((v) => ({
      ...v,
      currentTime: video.currentTime
    }));
  };

  video.onvolumechange = () => {
    update((v) => ({
      ...v,
      volume: video.volume
    }));
  };

  video.onended = () => {
    // Repeat-one: replay the same track instead of advancing the queue.
    if (get(repeatMode) === 2) {
      video.currentTime = 0;
      accumulatedTime = 0;
      addedPlay = false;
      safePlay();

      return;
    }

    toggleNextMedia.set(true);
    update((v) => ({
      ...v,
      ended: true
    }));
  };

  video.onclick = () => {
    handlePlay();
  };

  // Hard error (network drop, decode failure, unsupported source). The element
  // is now stuck — surface it and let the user resume via the bar or play.
  video.onerror = () => {
    errored = true;
    clearStallTimer();
    toast.error("Playback issue — click the progress bar or press play to resume");
  };

  // Buffering: playback stopped waiting for data. Only complain if it drags on,
  // so brief hiccups don't spam toasts.
  video.onwaiting = () => {
    clearStallTimer();
    stallTimer = setTimeout(() => {
      stallTimer = null;
      if (isPlaying && !errored)
        toast.error("Playback stalled — click the progress bar or press play to resume");
    }, 5000);
  };

  // Data is flowing again.
  video.onplaying = () => {
    clearStallTimer();
    if (errored) {
      errored = false;
      toast.success("Playback resumed");
    }
  };

  video.onpause = () => {
    clearStallTimer();
  };

  set({
    video,
    subtitle,
    currentTime: 0,
    duration: 0,
    volume: 0.3,
    loaded: false,
    ended: false,
    isPlaying: false
  });

  return {
    subscribe,
    play: handlePlay,
    setSrc(mediaUri: string, subsUri?: string) {
      // New media — clear any leftover recovery state from the previous track.
      errored = false;
      pendingSeek = null;
      clearStallTimer();
      video.src = mediaUri;
      subtitle.src = subsUri || "";

      if (subsUri) {
        // The language rides along in the file name, so the track is announced as
        // whatever was actually uploaded rather than always as English.
        const lang = subtitleLangFromUri(subsUri);

        subtitle.srclang = lang;
        subtitle.label = subtitleLabel(lang);
        video.textTracks[0].mode = "showing";
      } else video.textTracks[0].mode = "disabled";

      video.load();
    },
    mute: () => {
      video.muted = !video.muted;
    },
    seek: (time: number) => {
      // If the stream errored, a plain currentTime set is a no-op — reload the
      // source and resume at the clicked position instead.
      if (errored || video.error || video.readyState === 0) {
        recover(time);
        return;
      }
      video.currentTime = time;
    },
    setVolume: (value: number) => {
      video.volume = value;
    },
    reset: () => {
      video.currentTime = 0;
      video.pause();
      update((v) => ({ ...v, ended: false }));
    },
    togglePip: () => {
      (async () => {
        try {
          if (video !== document.pictureInPictureElement) await video.requestPictureInPicture();
          else await document.exitPictureInPicture();
        } catch (error) {
          console.log(error);
        }
      })();
    }
  };
};

export const isDarkMode = writable(true);
const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
isDarkMode.set(mediaQuery.matches);

window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (event) => {
  isDarkMode.set(event.matches);
});

export const usersList = writable<{ data: User[]; fetching: boolean }>({
  data: [],
  fetching: false
});

export const navNotifications = (() => {
  const { update, subscribe } = writable<NavNotification[]>([]);

  return {
    subscribe,
    addNavNotification: (n: NavNotification) => {
      update((val) => [...val, n]);
    },

    removeNavNotification: (nId: string) => {
      update((val) => val.filter((n) => n.id !== nId));
    },

    editNotification: (activeID: string, edits: any) => {
      update((val) => {
        let editItm = val.filter((n) => n.id === activeID);
        let nVal = val.filter((n) => n.id !== activeID);
        nVal = [...nVal, { ...editItm[0], ...edits }];

        return nVal;
      });
    }
  };
})();

export const currentUser = writable<User>({
  _id: ""
} as User);

export const getUserInfo = () => {
  const cuser = get(currentUser);

  if (cuser._id) {
    fetchGraphQL<GetUserInfoData, GetUserInfoVars>(getUserInfoQuery, {
      id: cuser._id,
      username: cuser.username
    }).then((res) => {
      if (res) {
        currentUser.set(res.getUserInfo);
        localStorage.setItem("user", JSON.stringify({ ...res.getUserInfo }));
      }
    });
  }
};

const createNavigation = () => {
  const { subscribe, set, update } = writable<{
    screens: MediaListStore[];
    currentScreen: MediaListStore;
  }>({
    currentScreen: {
      data: [],
      fetching: false,
      playlist: { id: "", name: "" }
    } as unknown as MediaListStore,
    screens: []
  });

  return {
    subscribe,
    add: (playlist: PlaylistClient) => {
      update((v) => {
        const newScreen = new MediaListStore(playlist);
        const newScreens = [...v.screens, newScreen];
        return {
          screens: newScreens,
          currentScreen: newScreens[newScreens.length - 1]
        };
      });
    },
    prev: () => {
      update((v) => {
        if (v.screens.length > 0) {
          const newScreens = v.screens.slice(0, v.screens.length - 1);
          return { screens: newScreens, currentScreen: newScreens[newScreens.length - 1] };
        }
        return v;
      });
    },
    reset: (playlist: PlaylistClient) => {
      const newScreen = new MediaListStore(playlist);
      set({ currentScreen: newScreen, screens: [newScreen] });
    }
  };
};

export class MediaListStore {
  static db: Loki;
  static mediaColl: Collection<Media>;
  static localColl: Collection<any>;
  static usersColl: Collection<User>;
  static mutationsColl: Collection<MediaMutationItem>;
  static playlistsColl: Collection<LocalPlaylist>;
  static adapter = new LokiIndexedAdapter("loki");

  static lokidb = new Loki("db.json", {
    autosave: true,
    autosaveInterval: 5000,
    adapter: MediaListStore.adapter
  });

  static {
    this.lokidb.loadDatabase({}, (err) => {
      if (err) {
        console.log(err);
      } else {
        if (this.lokidb.getCollection("media") === null)
          this.lokidb.addCollection("media", { unique: ["_id"] });
        if (this.lokidb.getCollection("local") === null)
          this.lokidb.addCollection("local", { unique: ["_id"] });
        if (this.lokidb.getCollection("mutations") === null)
          this.lokidb.addCollection("mutations", { unique: ["_id"] });
        if (this.lokidb.getCollection("users") === null)
          this.lokidb.addCollection("users", { unique: ["_id"] });
        if (this.lokidb.getCollection("playlists") === null) {
          let pLists = this.lokidb.addCollection("playlists");
          pLists.insert([
            {
              _id: IDLibrary,
              name: "Library",
              items: []
            },
            {
              _id: IDAlbums,
              name: "Albums",
              items: []
            },
            {
              _id: IDQuickPlay,
              name: "Quick Play",
              items: []
            },
            {
              _id: IDTrash,
              name: "Recently Deleted",
              items: []
            }
          ]);
        }

        this.mediaColl = this.lokidb.getCollection<Media>("media");
        this.localColl = this.lokidb.getCollection("local");
        this.usersColl = this.lokidb.getCollection<User>("users");
        this.mutationsColl = this.lokidb.getCollection<MediaMutationItem>("mutations");
        this.playlistsColl = this.lokidb.getCollection<LocalPlaylist>("playlists");
        dbInitialized.set(true);
      }
    });
  }

  fetching = $state(false);
  // true while fetching the whole playlist/collection at once (cloud_sync), distinct from paging.
  syncing = $state(false);
  data: Media[] = $state([]);
  playlist: PlaylistClient = {
    id: IDLibrary,
    name: "Library",
    mediaType: MediaType.Playlist,
    offsetID: ""
  };

  constructor(playlist?: PlaylistClient) {
    if (playlist) this.playlist = playlist;
    MediaListStore.mediaColl.on("update", (updatedDoc: Media) => {
      const cMedia = get(currentMedia);

      editMedia.update((eMedia) => eMedia.map((m) => (m._id === updatedDoc._id ? updatedDoc : m)));
      if (updatedDoc._id === cMedia._id) currentMedia.set({ ...cMedia, ...updatedDoc });

      const protectedView =
        [IDLibrary, IDAlbums].includes(this.playlist.id) ||
        this.playlist.mediaType === MediaType.Album;

      // Quick Play (and other client-side lists) track membership in the playlists collection,
      // not in the media's parents — so check both sources before dropping the item.
      const localList = MediaListStore.playlistsColl?.findOne({ _id: this.playlist.id });
      const isMember =
        updatedDoc.parents.some((p) => p.parent._id === this.playlist.id) ||
        (localList?.items.includes(updatedDoc._id) ?? false);

      if (protectedView || isMember)
        this.data = this.data.map((m) => (m._id === updatedDoc._id ? updatedDoc : m));
      else this.data = this.data.filter((m) => m._id !== updatedDoc._id);

      MediaListStore.lokidb.saveDatabase();
    });

    MediaListStore.mediaColl.on("delete", (updatedDoc: Media) => {
      const cMedia = get(currentMedia);
      if (updatedDoc._id === cMedia._id) currentMedia.set({ ...emptyMedia });
      const mIdx = this.data.findIndex((m) => m._id === updatedDoc._id);
      if (mIdx > -1) this.data.splice(mIdx, 1);

      MediaListStore.lokidb.saveDatabase();
    });

    MediaListStore.playlistsColl.on("update", (updatedList: LocalPlaylist) => {
      if (this.playlist.id === updatedList._id) {
        const nMedia = [...this.data, ...this.resolveMedia(updatedList._id)];
        this.data = this.getUniqueEntries(nMedia);
      }

      MediaListStore.lokidb.saveDatabase();
    });
  }

  static resetStore() {
    MediaListStore.mediaColl.findAndRemove({});
    MediaListStore.localColl.findAndRemove({});
    MediaListStore.usersColl.findAndRemove({});
    MediaListStore.getUsers();

    if (MediaListStore.lokidb.getCollection("playlists")) {
      MediaListStore.playlistsColl.findAndRemove({});

      MediaListStore.playlistsColl.insert([
        {
          _id: IDLibrary,
          name: "Library",
          items: []
        },
        {
          _id: IDAlbums,
          name: "Albums",
          items: []
        },
        {
          _id: IDQuickPlay,
          name: "Videos",
          items: []
        }
      ]);

      MediaListStore.lokidb.saveDatabase();

      MediaListStore.getCollections();
    }
  }

  getUniqueEntries(items: Media[]) {
    const uniqueItms = new Set();

    items = items.filter((itm) => {
      if (uniqueItms.has(itm._id)) return false;

      uniqueItms.add(itm._id);
      return true;
    });

    return items;
  }

  resolveMedia(pID: string) {
    let mItems: Media[] = [];

    let pList: LocalPlaylist | null = MediaListStore.playlistsColl.findOne({
      _id: pID
    });

    if (pList)
      pList.items.forEach((id) => {
        let mItem = MediaListStore.mediaColl.findOne({ _id: id });

        mItem && mItems.push(mItem);
      });

    return this.getUniqueEntries(mItems);
  }

  static addStorageMedia(mID: string, loc: string) {
    const mItem = MediaListStore.mediaColl.findOne({ _id: mID });

    if (loc && mItem) {
      MediaListStore.mediaColl.update({
        ...mItem,
        localLocation: loc
      });
    }
  }

  // Drop the on-disk copy: delete the file through the desktop bridge, then
  // forget the path so playback falls back to the remote URL. Only clears on a
  // successful delete, so a file that can't be removed stays marked as local.
  static async removeStorageMedia(mID: string) {
    const mItem = MediaListStore.mediaColl.findOne({ _id: mID });

    if (!mItem?.localLocation || typeof window.api === "undefined") return false;

    await window.api.invokeClearDownload({ location: mItem.localLocation });

    MediaListStore.mediaColl.update({
      ...mItem,
      localLocation: ""
    });

    return true;
  }
  // Whether a given item is already present in a collection's locally-cached item list. Used to
  // decide if "Show in Collection" can jump straight to the item instead of full-syncing first.
  static isMediaInPlaylist(playlistId: string, mediaId: string): boolean {
    const pList = MediaListStore.playlistsColl?.findOne({ _id: playlistId });
    return !!pList && pList.items.includes(mediaId);
  }
  static getMedia(mediaID: string, setCurrent = false, setHead = false) {
    let mItem: Media | null = MediaListStore.mediaColl.findOne({ _id: mediaID });

    if (mItem) {
      setHead && mediaListHead.set(mItem);
      setCurrent && currentMedia.set(mItem);
    }

    fetchGraphQL<GetMediaQueryData, GetMediaQueryVars>(getMediaQuery, {
      mediaID
    }).then((res) => {
      if (res.getMedia) {
        mItem = mItem || MediaListStore.mediaColl.findOne({ _id: res.getMedia._id });

        mItem = mItem
          ? MediaListStore.mediaColl.update({ ...mItem, ...res.getMedia })
          : MediaListStore.mediaColl.insert(res.getMedia) || null;

        setHead && mItem && mediaListHead.set(mItem);
        setCurrent && currentMedia.set(res.getMedia);
      }
    });
  }
  static getCollections() {
    collections.set(
      MediaListStore.mediaColl.find({
        $or: [{ mediaType: MediaType.Playlist }, { mediaType: MediaType.Collection }]
      })
    );

    fetchGraphQL<GetMediaByTypeQueryData, GetMediaByTypeQueryVars>(getMediaByTypeQuery, {
      mediaType: [MediaType.Playlist, MediaType.Collection]
    }).then((res) => {
      if (res) {
        res.getMediaByType.forEach((c) => {
          const mItem = MediaListStore.mediaColl.findOne({ _id: c._id });

          if (mItem) MediaListStore.mediaColl.update({ ...mItem, ...c });
          else MediaListStore.mediaColl.insert(c);

          MediaListStore.playlistsColl.insert({ _id: c._id, name: c.name, items: [] });
        });
        collections.set(res.getMediaByType);
      }
    });
  }
  getPlaylists() {
    const pLists = MediaListStore.mediaColl.find({ mediaType: MediaType.Playlist });
    this.data = pLists;
    this.fetching = true;

    fetchGraphQL<GetMediaByTypeQueryData, GetMediaByTypeQueryVars>(getMediaByTypeQuery, {
      mediaType: [MediaType.Playlist]
    })
      .then((res) => {
        if (res) {
          res.getMediaByType.forEach((p) => {
            const mItem = MediaListStore.mediaColl.findOne({ _id: p._id });
            mItem
              ? MediaListStore.mediaColl.update({ ...mItem, ...p })
              : MediaListStore.mediaColl.insert(p);
            MediaListStore.playlistsColl.insert({ _id: p._id, name: p.name, items: [] });
          });

          this.data = res.getMediaByType;
          this.fetching = false;
        }
      })
      .catch(() => {
        this.fetching = false;
      });
  }
  static getUsers() {
    const uList = MediaListStore.usersColl.find({});
    usersList.set({ data: uList, fetching: true });

    fetchGraphQL<GetUsersData, {}>(getUsersQuery, {}).then((res) => {
      if (res) {
        MediaListStore.usersColl.findAndRemove({});
        MediaListStore.usersColl.insert(res.getUsers);
        usersList.set({ data: res.getUsers, fetching: false });
      }
    });
  }
  refreshPlaylists() {
    const pLists = MediaListStore.mediaColl.find({ mediaType: MediaType.Playlist });
    this.data = pLists;
    this.fetching = true;

    fetchGraphQL<GetMediaByTypeQueryData, GetMediaByTypeQueryVars>(getMediaByTypeQuery, {
      mediaType: [MediaType.Playlist]
    }).then((res) => {
      if (res) {
        this.data = res.getMediaByType;
        this.fetching = false;
      }
    });
  }
  inQuickPlay(mediaID: string) {
    let pList: LocalPlaylist | null = MediaListStore.playlistsColl.findOne({
      _id: IDQuickPlay
    });

    if (pList) return pList.items.includes(mediaID);

    return false;
  }
  getPlaylistMedia(vars: GetPlaylistMediaVars) {
    // The recycle bin lives in its own collection on the server and isn't paginated,
    // so it bypasses the normal playlist/media-collection plumbing entirely.
    if (vars.playlist.id === IDTrash) {
      if (!vars.mediaID) this.getDeletedMedia();
      return;
    }

    let pList: LocalPlaylist | null = MediaListStore.playlistsColl.findOne({
      _id: vars.playlist.id
    });

    // limit === 0 grabs the whole playlist/collection at once; show a dedicated sync indicator.
    if (vars.limit === 0) this.syncing = true;

    if (!vars.mediaID) {
      this.data = [];
      this.fetching = true;
      MediaListStore.getMedia(vars.playlist.id, false, true);
      isPlaylistEnd.set(false);
    }

    if (pList) {
      const changeListExists = pList.items.length && vars.mediaID === "";

      this.data = this.resolveMedia(vars.playlist.id);
      this.fetching = !changeListExists;

      //if (changeListExists) return;
    } else {
      pList =
        MediaListStore.playlistsColl.insert({
          _id: vars.playlist.id,
          name: vars.playlist.name,
          items: []
        }) || null;

      this.data = [];
      this.fetching = true;
    }

    if ([IDQuickPlay].includes(vars.playlist.id)) {
      this.data = this.resolveMedia(vars.playlist.id);
      this.fetching = false;
      this.syncing = false;

      return;
    }

    fetchGraphQL<GetPlaylistMediaData, GetPlaylistMediaVars>(getPlaylistMediaQuery, vars)
      .then((res) => {
        if (res) {
          const mHead = get(mediaListHead);

          // limit === 0 fetched the whole playlist, so there is nothing left to page in.
          isPlaylistEnd.set(vars.limit === 0 || res.getPlaylistMedia.length === 0);

          res.getPlaylistMedia.forEach((m) => {
            const mItem = MediaListStore.mediaColl.findOne({ _id: m._id });

            mItem
              ? MediaListStore.mediaColl.update({ ...mItem, ...m })
              : MediaListStore.mediaColl.insert(m);

            pList && !pList.items.find((itm) => itm === m._id) && pList.items.push(m._id);
          });

          if (pList && vars.limit === 0) pList.items = res.getPlaylistMedia.map((m) => m._id);

          pList && MediaListStore.playlistsColl.update(pList);

          this.data = this.resolveMedia(
            [IDAlbums, IDLibrary].includes(vars.playlist.id) ? vars.playlist.id : mHead._id
          );
          this.fetching = false;
          this.syncing = false;
        }
      })
      .catch(() => {
        this.fetching = false;
        this.syncing = false;
      });
  }
  refreshPlaylistMedia = (vars: GetPlaylistMediaVars) => {
    if (vars.playlist.id === IDTrash) {
      this.getDeletedMedia();
      return;
    }

    let pList: LocalPlaylist | null = MediaListStore.playlistsColl.findOne({
      _id: vars.playlist.id
    });

    if (pList) {
      this.data = this.resolveMedia(vars.playlist.id);
      this.fetching = false;

      if (pList.items.length) {
        this.fetching = true;

        fetchGraphQL<GetPlaylistMediaData, GetPlaylistMediaVars>(getPlaylistMediaQuery, {
          ...vars,
          limit: pList.items.length
        }).then((res) => {
          pList.items = [];

          res.getPlaylistMedia.forEach((m) => {
            const mItem = MediaListStore.mediaColl.findOne({ _id: m._id });

            mItem
              ? MediaListStore.mediaColl.update({ ...mItem, ...m })
              : MediaListStore.mediaColl.insert(m);

            pList.items.push(m._id);
          });

          MediaListStore.playlistsColl.update(pList);

          this.data = this.resolveMedia(vars.playlist.id);
          this.fetching = false;
        });
      }
    }
  };
  reorderPlaylist = (vars: ReorderPlaylistMutationVars) => {
    const mItem = MediaListStore.mediaColl.findOne({ _id: vars.mediaID });

    let pList = MediaListStore.playlistsColl?.findOne({
      _id: vars.playlist.id
    });

    if (mItem && pList) {
      const mItm = this.data.find(
        (m) =>
          m.parents.filter(
            (p) => p.parent._id === vars.playlist.id && p.order === vars.destinationOrder
          ).length
      );

      if (mItm) {
        const insertIdx = pList.items.findIndex((itm) => itm === mItm._id);
        const itmIdx = pList.items.findIndex((itm) => itm === vars.mediaID);

        if (insertIdx > -1 && itmIdx > -1) {
          pList.items.splice(insertIdx, 0, pList.items.splice(itmIdx, 1)[0]);
          MediaListStore.playlistsColl.update(pList);

          this.data = this.resolveMedia(vars.playlist.id);
          this.fetching = false;
        }
      }
    }

    fetchGraphQL<ReorderPlaylistMutationData, ReorderPlaylistMutationVars>(
      reorderPlaylistMutation,
      vars
    )
      .then((res) => {
        if (res) MediaListStore.mediaColl.update({ ...mItem, ...res.reorderPlaylist });
      })
      .catch(() => {
        if (MediaListStore.mutationsColl)
          MediaListStore.mutationsColl.insert({
            _id: nanoid(10),
            query: reorderPlaylistMutation,
            vars
          });
      });
  };
  reorderQuickPlay = (vars: ReorderQuickPlayVars) => {
    const mItem = MediaListStore.mediaColl.findOne({ _id: vars.mediaID });

    let pList = MediaListStore.playlistsColl?.findOne({
      _id: IDQuickPlay
    });

    if (mItem && pList) {
      const itmIdx = pList.items.findIndex((itm) => itm === vars.mediaID);

      if (vars.destinationIdx > -1 && itmIdx > -1) {
        pList.items.splice(vars.destinationIdx, 0, pList.items.splice(itmIdx, 1)[0]);
        MediaListStore.playlistsColl.update(pList);

        this.data = this.resolveMedia(IDQuickPlay);
        this.fetching = false;
      }
    }
  };
  static changeRating = (vars: ChangeRatingMutationVars) => {
    const mItem = MediaListStore.mediaColl?.findOne({ _id: vars.mediaID });

    mItem && MediaListStore.mediaColl.update({ ...mItem, rating: vars.rating });

    fetchGraphQL<ChangeRatingMutationData, ChangeRatingMutationVars>(changeRatingMutation, vars)
      .then((res) => {
        if (res) MediaListStore.mediaColl.update({ ...mItem, ...res.changeRating });
      })
      .catch(() => {
        if (MediaListStore.mutationsColl) {
          MediaListStore.mutationsColl.insert({
            _id: nanoid(10),
            query: changeRatingMutation,
            vars
          });
        }
      });
  };
  // Loads the recycle bin ("Recently Deleted"). These items live in a separate
  // server collection and are never written into the local media/playlists store.
  getDeletedMedia() {
    this.data = [];
    this.fetching = true;
    this.syncing = false;
    isPlaylistEnd.set(true);

    fetchGraphQL<GetDeletedMediaData, {}>(getDeletedMediaQuery, {})
      .then((res) => {
        if (res) this.data = res.getDeletedMedia;
        this.fetching = false;
      })
      .catch(() => {
        this.fetching = false;
      });
  }

  restoreMedia(mediaID: string[]) {
    // Drop the restored rows from the trash view immediately; they reappear in the
    // library on its next load (the server re-inserts them with their original parents).
    this.data = this.data.filter((m) => !mediaID.includes(m._id));

    fetchGraphQL<RestoreMediaData, RestoreMediaVars>(restoreMediaMutation, { mediaID })
      .then((res) => {
        if (res)
          toast.success(
            `Restored ${res.restoreMedia.length} item${res.restoreMedia.length === 1 ? "" : "s"}`
          );
      })
      .catch(() => toast.error("Restore failed"));
  }

  emptyTrash() {
    this.data = [];

    fetchGraphQL<EmptyTrashData, {}>(emptyTrashMutation, {})
      .then((res) => {
        if (res)
          toast.success(
            `Emptied Recently Deleted (${res.emptyTrash} item${res.emptyTrash === 1 ? "" : "s"})`
          );
      })
      .catch(() => toast.error("Failed to empty trash"));
  }

  static deleteMedia = (vars: DeleteMediaMutationVars) => {
    let pLists: LocalPlaylist[] | null = MediaListStore.playlistsColl?.find({});

    vars.mediaID.forEach((mID) => MediaListStore.mediaColl?.findAndRemove({ _id: mID }));

    pLists.forEach((pList) => {
      pList.items = pList.items.filter((itm) => !vars.mediaID.includes(itm));

      MediaListStore.playlistsColl.update(pList);
    });

    fetchGraphQL<DeleteMediaMutationData, DeleteMediaMutationVars>(deleteMediaMutation, vars)
      .then((res) => {
        // With deleteChildren the server cascades the delete to nested items; mirror
        // that by dropping any extra ids it reports from the local store too.
        if (res) {
          const extra = res.deleteMedia
            .map((m) => m._id)
            .filter((id) => !vars.mediaID.includes(id));

          if (extra.length) {
            extra.forEach((id) => MediaListStore.mediaColl?.findAndRemove({ _id: id }));
            MediaListStore.playlistsColl?.find({}).forEach((pList) => {
              pList.items = pList.items.filter((itm) => !extra.includes(itm));
              MediaListStore.playlistsColl.update(pList);
            });
          }
        }

        toast.success("Moved to Recently Deleted");
      })
      .catch(() => {
        if (MediaListStore.mutationsColl) {
          MediaListStore.mutationsColl.insert({
            _id: nanoid(10),
            query: deleteMediaMutation,
            vars
          });
        }
      });
  };
  static addBookmark = (vars: AddBookmarkMutationVars) => {
    const mItem = MediaListStore.mediaColl?.findOne({ _id: vars.mediaID });

    if (mItem && !vars.ytID) {
      const nBookmarks = mItem.bookmarks.slice();
      nBookmarks.push({ note: vars.note, time: vars.time });

      MediaListStore.mediaColl.update({ ...mItem, bookmarks: nBookmarks });
    }

    fetchGraphQL<AddBookmarkMutationData, AddBookmarkMutationVars>(addBookmarkMutation, vars)
      .then((res) => {
        if (res) MediaListStore.mediaColl.update({ ...mItem, ...res.addBookmark });
      })
      .catch(() => {
        MediaListStore.mutationsColl.insert({
          _id: nanoid(10),
          query: addBookmarkMutation,
          vars
        });
      });
  };
  static removeBookmark = (vars: RemoveBookmarkMutationVars) => {
    const mItem = MediaListStore.mediaColl?.findOne({ _id: vars.mediaID });

    if (mItem) {
      const nBookmarks = mItem.bookmarks.filter((b) => b.time !== vars.time);

      MediaListStore.mediaColl.update({ ...mItem, bookmarks: nBookmarks });
    }

    fetchGraphQL<RemoveBookmarkMutationData, RemoveBookmarkMutationVars>(
      removeBookmarkMutation,
      vars
    )
      .then((res) => {
        if (res) MediaListStore.mediaColl.update({ ...mItem, ...res.removeBookmark });
      })
      .catch(() => {
        if (MediaListStore.mutationsColl) {
          MediaListStore.mutationsColl.insert({
            _id: nanoid(10),
            query: removeBookmarkMutation,
            vars
          });
        }
      });
  };
  static updateBookmark = (vars: UpdateBookmarkMutationVars) => {
    const mItem = MediaListStore.mediaColl?.findOne({ _id: vars.mediaID });

    if (mItem) {
      const nBookmarks = mItem.bookmarks.map((b) =>
        b.time === vars.time ? { ...b, note: vars.note } : b
      );

      MediaListStore.mediaColl.update({ ...mItem, bookmarks: nBookmarks });
    }

    fetchGraphQL<UpdateBookmarkMutationData, UpdateBookmarkMutationVars>(
      updateBookmarkMutation,
      vars
    )
      .then((res) => {
        if (res) MediaListStore.mediaColl.update({ ...mItem, ...res.updateBookmark });
      })
      .catch(() => {
        if (MediaListStore.mutationsColl) {
          MediaListStore.mutationsColl.insert({
            _id: nanoid(10),
            query: updateBookmarkMutation,
            vars
          });
        }
      });
  };
  static addCollection = (vars: AddToCollectionMutationVars) => {
    let pList: LocalPlaylist | null = MediaListStore.playlistsColl?.findOne({
      _id: vars.collectionID
    });

    vars.mediaID.forEach((mID) => {
      const mItem = MediaListStore.mediaColl.findOne({ _id: mID });
      const cItem = MediaListStore.mediaColl.findOne({ _id: vars.collectionID });

      if (mItem && cItem) {
        const filteredParents = mItem.parents.filter((p) => p.parent._id !== vars.collectionID);
        MediaListStore.mediaColl.update({
          ...mItem,
          parents: [
            ...filteredParents,
            {
              parent: {
                _id: vars.collectionID,
                name: cItem.name,
                mediaType: MediaType.Collection
              } as Media,
              order: ""
            }
          ]
        });
      }
    });

    if (pList) {
      vars.position === CollectionPositionType.Front
        ? pList.items.unshift(...vars.mediaID)
        : pList.items.push(...vars.mediaID);

      MediaListStore.playlistsColl.update(pList);
    }

    fetchGraphQL<AddToCollectionMutationData, AddToCollectionMutationVars>(
      addToCollectionMutation,
      vars
    )
      .then((res) => {
        if (res) {
          res.addToCollection.forEach((m) => {
            const mItem = MediaListStore.mediaColl?.findOne({ _id: m._id });
            if (mItem) MediaListStore.mediaColl.update({ ...mItem, m });
          });
        }
      })
      .catch(() => {
        if (MediaListStore.mutationsColl) {
          MediaListStore.mutationsColl.insert({
            _id: nanoid(10),
            query: addToCollectionMutation,
            vars
          });
        }
      });
  };
  static deleteCollection = (vars: DeleteCollectionMutationVars) => {
    let pList = MediaListStore.playlistsColl?.findOne({
      _id: vars.collectionID
    });

    // Drop the local membership first so the mediaColl update handler below sees up-to-date
    // membership — Quick Play and other client-side lists are tracked here, not in parents.
    if (pList) {
      pList.items = pList.items.filter((itm) => !vars.mediaID.includes(itm));

      MediaListStore.playlistsColl.update(pList);
    }

    vars.mediaID.forEach((mID) => {
      const mItem = MediaListStore.mediaColl.findOne({ _id: mID });

      if (mItem) {
        MediaListStore.mediaColl.update({
          ...mItem,
          parents: mItem.parents.filter((p) => p.parent._id !== vars.collectionID)
        });
      }
    });

    if (vars.collectionID === IDQuickPlay) return;

    fetchGraphQL<DeleteCollectionMutationData, DeleteCollectionMutationVars>(
      deleteCollectionMutation,
      vars
    )
      .then((res) => {
        if (res)
          res.deleteCollection.forEach((m) => {
            const mItem = MediaListStore.mediaColl.findOne({ _id: m._id });
            if (mItem) MediaListStore.mediaColl.update({ ...mItem, m });
          });
      })
      .catch(() => {
        if (MediaListStore.mutationsColl) {
          MediaListStore.mutationsColl.insert({
            _id: nanoid(10),
            query: deleteCollectionMutation,
            vars
          });
        }
      });
  };
  static updateMedia = (vars: UpdateMediaMutationVars) => {
    const parseVal = (val: unknown) => {
      const dateFormats = [moment.ISO_8601, "MM/DD/YYYY", "DD/MM/YYYY", "YYYY-MM-DD", "YYYY.MM.DD"];

      if (val === "") return val;
      else if (typeof val === "string") {
        if (!isNaN(Number(val)) && !isNaN(parseFloat(val))) return parseInt(val);
        else if (moment(val as MomentInput, dateFormats, true).isValid()) return new Date(val);
      }

      return val;
    };

    vars.mediaID.forEach((mID) => {
      const mItem = MediaListStore.mediaColl.findOne({ _id: mID });

      if (!mItem) return;
      const nameIdx = vars.updates.findIndex((d) => d.name === "name");
      const tagsIdx = vars.updates.findIndex((d) => d.name === "tags");
      const descIdx = vars.updates.findIndex((d) => d.name === "description");
      const artIdx = vars.updates.findIndex((d) => d.name === "artwork");
      let nMeta = mItem.metadata.slice();

      for (let j = 0; j < vars.updates.length; j++) {
        let metaVal = {
          name: vars.updates[j].name,
          value: vars.updates[j].value
        };

        if (
          [
            "name",
            "tags",
            "description",
            "artwork",
            "location",
            "playDate",
            "playCount",
            "size",
            "totalTime",
            "kind"
          ].includes(metaVal.name)
        )
          continue;

        switch (vars.updates[j].edit) {
          case MediaUpdateType.Add:
          case MediaUpdateType.Edit:
            const mIdx = nMeta.findIndex((d) => d.name === metaVal.name);
            if (mIdx > -1) nMeta[mIdx].value = parseVal(metaVal.value);
            else {
              metaVal.value = parseVal(metaVal.value);

              nMeta.unshift(metaVal);
            }
            break;
          case MediaUpdateType.Delete:
            nMeta = nMeta.filter((d) => d.name !== metaVal.name);
            break;
        }
      }

      MediaListStore.mediaColl.update({
        ...mItem,
        name: nameIdx > -1 ? vars.updates[nameIdx].value : mItem.name,
        tags: tagsIdx > -1 ? vars.updates[tagsIdx].value : mItem.tags,
        description: descIdx > -1 ? vars.updates[descIdx].value : mItem.description,
        artwork: artIdx > -1 ? vars.updates[artIdx].value : mItem.artwork,
        metadata: nMeta
      });
    });

    fetchGraphQL<UpdateMediaMutationData, UpdateMediaMutationVars>(updateMediaMutation, vars)
      .then((res) => {
        if (res) {
          res.updateMedia.forEach((m) => {
            const mItem = MediaListStore.mediaColl.findOne({ _id: m._id });

            MediaListStore.mediaColl.update({ ...mItem, ...m });
          });

          toast.success(
            `Updated ${res.updateMedia.length} item${res.updateMedia.length === 1 ? "" : "s"}`
          );
        }
      })
      .catch(() => {
        MediaListStore.mutationsColl.insert({
          _id: nanoid(10),
          query: updateMediaMutation,
          vars
        });

        toast.error("Update failed — will retry when back online");
      });
  };
  static addQuickPlay = (vars: QuickAddVars) => {
    let pList: LocalPlaylist | null = MediaListStore.playlistsColl?.findOne({
      _id: IDQuickPlay
    });

    vars.mediaID.forEach((mID) => {
      const mItem = MediaListStore.mediaColl.findOne({ _id: mID });

      if (mItem) {
        MediaListStore.mediaColl.update({
          ...mItem,
          parents: mItem.parents.filter((p) => p.parent._id !== mID)
        });
      }
    });

    if (pList) {
      pList.items.unshift(...vars.mediaID);

      MediaListStore.playlistsColl.update(pList);
    }
  };
  static addPlay = (vars: AddPlayMutationVars) => {
    const mItem = MediaListStore.mediaColl?.findOne({ _id: vars.mediaID });

    if (mItem) {
      let playCntIdx = mItem.metadata.findIndex((m) => m.name === "playCount");
      let playDateIdx = mItem.metadata.findIndex((m) => m.name === "playDate");

      let nMeta = mItem.metadata.slice();

      playCntIdx > -1
        ? (nMeta[playCntIdx].value = nMeta[playCntIdx].value + 1)
        : nMeta.push({ name: "playCount", value: 1 });
      playDateIdx > -1
        ? (nMeta[playDateIdx].value = new Date())
        : nMeta.push({ name: "playDate", value: new Date() });

      MediaListStore.mediaColl.update({
        ...mItem,
        metadata: nMeta
      });
    }

    fetchGraphQL<AddPlayMutationData, AddPlayMutationVars>(addPlayMutation, vars)
      .then((res) => {
        if (res) MediaListStore.mediaColl.update({ ...mItem, ...res.addPlay });
      })
      .catch(() => {
        MediaListStore.mutationsColl.insert({
          _id: nanoid(10),
          query: addPlayMutation,
          vars
        });
      });
  };
  static setPermissions = (vars: SetPermissionsMutationVars) => {
    fetchGraphQL<SetPermissionsMutationData, SetPermissionsMutationVars>(
      setPermissionsMutation,
      vars
    )
      .then((res) => {
        if (res) {
          res.setPermissions.forEach((m) => {
            const mItem = MediaListStore.mediaColl.findOne({ _id: m._id });
            if (mItem) MediaListStore.mediaColl.update({ ...mItem, ...m });
          });
        }
      })
      .catch(() => {
        MediaListStore.mutationsColl.insert({
          _id: nanoid(10),
          query: setPermissionsMutation,
          vars
        });
      });
  };
  static addPlaylist = (vars: AddPlaylistMutationVars) => {
    fetchGraphQL<AddPlaylistMutationData, AddPlaylistMutationVars>(addPlaylistMutation, vars)
      .then((res) => {
        if (res) MediaListStore.getCollections();
      })
      .catch(() => {
        MediaListStore.mutationsColl.insert({
          _id: nanoid(10),
          query: addPlaylistMutation,
          vars
        });
      });
  };
  static updatePlaylistRules = (vars: UpdatePlaylistRulesMutationVars) => {
    fetchGraphQL<UpdatePlaylistRulesMutationData, UpdatePlaylistRulesMutationVars>(
      updatePlaylistRulesMutation,
      vars
    )
      .then((res) => {
        if (res) {
          const mItem = MediaListStore.mediaColl.findOne({ _id: res.updatePlaylistRules._id });
          if (mItem) MediaListStore.mediaColl.update({ ...mItem, ...res.updatePlaylistRules });
          MediaListStore.getCollections();
        }
      })
      .catch(() => {
        MediaListStore.mutationsColl.insert({
          _id: nanoid(10),
          query: updatePlaylistRulesMutation,
          vars
        });
      });
  };
  static addMedia = (vars: AddMediaMutationVars) => {
    fetchGraphQL<AddMediaMutationData, AddMediaMutationVars>(addMediaMutation, vars).then((res) => {
      if (res && vars.testRun && typeof window.api !== "undefined")
        window.api.invokeSaveTestRun(res.addMedia);
    });
  };
  searchMedia = (vars: GetSearchResultsQueryVars) => {
    if (!vars.offset) {
      const mItems = MediaListStore.mediaColl.find({ name: vars.query });

      this.data = mItems;
      this.fetching = false;
    }

    this.fetching = true;
    fetchGraphQL<GetSearchResultsQueryData, GetSearchResultsQueryVars>(getSearchResultsQuery, vars)
      .then((res) => {
        if (res) {
          res.search.forEach((m) => {
            const mItem = MediaListStore.mediaColl.findOne({ _id: m._id });

            mItem
              ? MediaListStore.mediaColl.update({ ...mItem, ...m })
              : MediaListStore.mediaColl.insert(m);
          });

          this.data = [...new Map([...this.data, ...res.search].map((m) => [m._id, m])).values()];
          this.fetching = false;
        }
      })
      .catch(() => {
        this.fetching = false;
      });
  };
  static getLocalMedia = (lID: string): Media | null => {
    const mItem = MediaListStore.localColl.find({ _id: lID });
    if (mItem.length > 0) return mItem[0];

    return null;
  };
  static addLocalMedia = (lMedia: Media) => {
    const mItem = MediaListStore.localColl.find({ _id: lMedia._id });

    if (mItem.length < 1) MediaListStore.localColl.insert(lMedia);
  };
  static sendOfflineMutations = () => {
    if (!navigator.onLine) return;

    let mutations = MediaListStore.mutationsColl.find({});

    const processMutations = async () => {
      for (const mutation of mutations) {
        const res = await fetchGraphQL(mutation.query, mutation.vars);

        try {
          res && MediaListStore.mutationsColl.remove(mutation);
        } catch (e) {
          return;
        }
      }
    };

    processMutations();
  };
  static isLocal = (mid: string) => {
    const mItem = MediaListStore.mediaColl.findOne({ _id: mid });

    return !!mItem?.localLocation;
  };

  // Work out what a track should play from, and repair its local flag on the way. Run
  // on every play so a file that is already on disk but not flagged — copied in by
  // hand, or downloaded before the media directory moved — is found and played from
  // disk, while a flag pointing at a file that has since gone is cleared so the item
  // stops claiming to be downloaded (and can be downloaded again). Returns the on-disk
  // path, or "" when the remote URL should be used instead.
  static async resolveLocalMedia(mid: string) {
    const mItem = MediaListStore.mediaColl.findOne({ _id: mid });

    if (!mItem || typeof window.api === "undefined") return "";

    const remote = mItem.metadata.find((m) => m.name === "location")?.value;

    const found = await window.api.invokeResolveDownload({
      location: serverRelPath(remote ? `${remote}` : "", get(storageUrl)),
      stored: mItem.localLocation
    });

    // Only write to Loki when the flag actually disagrees with what is on disk.
    if ((mItem.localLocation || "") !== found)
      MediaListStore.mediaColl.update({ ...mItem, localLocation: found });

    return found;
  }
  static getLocalFilename = (mid: string) => {
    const mItem = MediaListStore.mediaColl.findOne({ _id: mid });
    if (mItem && mItem.localLocation) return mItem.localLocation;

    return "";
  };
}

export const player = createPlayer();
export const collectionStack = createNavigation();

// Toggle shuffle. Turning it on snapshots the current queue into a shuffled
// order (current track first); turning it off clears it so playback returns to
// the natural list order.
export const toggleShuffle = () => {
  shuffleMode.update((on) => {
    const next = !on;
    if (next)
      shuffleOrder.set(
        buildShuffleOrder(get(collectionStack).currentScreen.data, get(currentMedia)._id)
      );
    else shuffleOrder.set([]);
    return next;
  });
};
