import Loki from "lokijs";
import LokiIndexedAdapter from "lokijs/src/loki-indexed-adapter";
import { writable, get } from "svelte/store";
import type { NavNotification } from "../interfaces/navnotification";
import moment, { type MomentInput } from "moment";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { nanoid } from "nanoid";
import type { GetUserInfoData, GetUserInfoVars } from "../interfaces/user";
import { getUserInfoQuery } from "../graphql";
import { fetchGraphQL } from "../utils/fetchGraphQL";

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
  getUsersQuery,
  addToCollectionMutation,
  deleteCollectionMutation,
  updateMediaMutation,
  setPermissionsMutation,
  addPlayMutation,
  addPlaylistMutation,
  addMediaMutation,
  getSearchResultsQuery
} from "../graphql";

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
  type AddMediaMutationData,
  type AddMediaMutationVars,
  type GetSearchResultsQueryData,
  type GetSearchResultsQueryVars,
  MediaUpdateType,
  IDAlbums,
  IDLibrary,
  CollectionPositionType,
  IDQuickPlay,
  type QuickAddVars,
  type ReorderQuickPlayVars,
  type MediaMutationItem
} from "../interfaces/media";

export const signup = writable(false);
export const forgot = writable(false);
export const fetchingUser = writable(false);
export const currentMedia = writable<Media>(emptyMedia);
export const togglePrevMedia = writable(false);
export const toggleNextMedia = writable(false);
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
export const apiUrl = writable(localStorage.getItem("apiUrl") || "");
export const storageUrl = writable(localStorage.getItem("storageUrl") || "");

export const createPlayer = () => {
  let accumulatedTime = 0;
  let addedPlay = false;
  let isPlaying = false;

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
  subtitle.label = "english_captions";
  subtitle.srclang = "en";
  subtitle.default = true;
  video.appendChild(subtitle);

  const handlePlay = () => {
    isPlaying = !isPlaying;
    isPlaying ? video.play() : video.pause();

    update((v) => ({
      ...v,
      isPlaying
    }));
  };

  video.onloadeddata = () => {
    accumulatedTime = 0;
    addedPlay = false;

    if (isPlaying) video.play();

    update((v) => ({
      ...v,
      video,
      subtitle,
      duration: video.duration,
      loaded: true
    }));
  };

  video.ontimeupdate = () => {
    accumulatedTime = accumulatedTime + 0.2;
    if (!addedPlay && video.duration) {
      if (accumulatedTime > 60 || accumulatedTime > video.duration * 0.4) {
        addedPlay = true;
        accumulatedTime = 0;
        database.addPlay({
          mediaID: get(currentMedia)._id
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
    toggleNextMedia.set(true);
    update((v) => ({
      ...v,
      ended: true
    }));
  };

  video.onclick = () => {
    handlePlay();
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
      video.src = mediaUri;
      subtitle.src = subsUri || "";

      if (subsUri) video.textTracks[0].mode = "showing";
      else video.textTracks[0].mode = "disabled";
      video.load();
    },
    mute: () => {
      video.muted = !video.muted;
    },
    seek: (time: number) => {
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

export const playlists = writable<{ data: Media[]; fetching: boolean }>({
  data: [],
  fetching: false
});

export const mediaList = writable<{ data: Media[]; fetching: boolean }>({
  data: [],
  fetching: false
});

export const searchList = writable<{ data: Media[]; fetching: boolean }>({
  data: [],
  fetching: false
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

export const playlist = writable<PlaylistClient>({
  id: IDLibrary,
  name: "Library",
  mediaType: MediaType.Playlist,
  offsetID: ""
});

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
const createDatabase = () => {
  const { set, subscribe } = writable<{
    db: Loki | null;
    initialized: boolean;
  }>({ db: null, initialized: false });

  let adapter = new LokiIndexedAdapter("loki");

  const lokidb = new Loki("db.json", {
    autosave: true,
    autosaveInterval: 5000,
    adapter
  });

  lokidb.loadDatabase({}, (err) => {
    if (err) {
      console.log(err);
    } else {
      if (lokidb.getCollection("media") === null)
        lokidb.addCollection("media", { unique: ["_id"] });
      if (lokidb.getCollection("local") === null)
        lokidb.addCollection("local", { unique: ["_id"] });
      if (lokidb.getCollection("mutations") === null)
        lokidb.addCollection("mutations", { unique: ["_id"] });
      if (lokidb.getCollection("users") === null)
        lokidb.addCollection("users", { unique: ["_id"] });
      if (lokidb.getCollection("playlists") === null) {
        let pLists = lokidb.addCollection("playlists");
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
          }
        ]);
      }

      set({ db: lokidb, initialized: true });
    }
  });

  const updateMedia = (mItem: Media, uItem: Media) => {
    const mediaColl = lokidb?.getCollection("media");

    if (mediaColl) {
      let eMedia = get(editMedia).slice();
      mediaColl.update({ ...mItem, ...uItem });
      lokidb.saveDatabase();

      get(currentMedia)._id === mItem._id && currentMedia.set({ ...mItem, ...uItem });
      if (eMedia.length && eMedia[0]._id === mItem._id) {
        eMedia[0] = { ...mItem, ...uItem };
        editMedia.set(eMedia);
      }

      let mList = get(mediaList).data.slice();
      const mIdx = mList.findIndex((m) => m._id === mItem._id);

      if (mIdx > -1) {
        mList[mIdx] = mItem;
        mediaList.update((list) => ({ ...list, data: mList }));
      }
    }
  };

  const resolveMedia = (pID: string) => {
    let mItems: Media[] = [];
    const mediaColl = lokidb?.getCollection("media");
    const playlistsColl = lokidb?.getCollection("playlists");

    if (mediaColl && playlistsColl) {
      let pList: LocalPlaylist | null = playlistsColl.findOne({
        _id: pID
      });

      if (pList)
        pList.items.forEach((id) => {
          let mItem: Media = mediaColl.findOne({ _id: id });

          mItem && mItems.push(mItem);
        });

      return mItems;
    }

    return [];
  };

  return {
    subscribe,
    resetStore: () => {
      const mediaColl = lokidb?.getCollection("media");
      const localColl = lokidb?.getCollection("local");
      const usersColl = lokidb?.getCollection("users");
      const playlistsColl = lokidb?.getCollection("playlists");

      if (lokidb.getCollection("media")) mediaColl.findAndRemove({});
      if (lokidb.getCollection("local")) localColl.findAndRemove({});
      if (lokidb.getCollection("users")) {
        usersColl.findAndRemove({});
        database.getUsers();
      }
      if (lokidb.getCollection("playlists")) {
        playlistsColl.findAndRemove({});

        playlistsColl.insert([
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

        lokidb.saveDatabase();

        database.getCollections();
        database.getPlaylists();
      }
    },
    addStorageMedia: (mID: string, loc: string) => {
      const mediaColl = lokidb?.getCollection("media");

      if (mediaColl) {
        const mItem: Media = mediaColl.findOne({ _id: mID });

        if (loc && mItem) {
          updateMedia(mItem, {
            ...mItem,
            localLocation: loc
          });
        }

        lokidb.saveDatabase();
      }
    },
    getMedia: (mediaID: string, setCurrent = false, setHead = false) => {
      const mediaColl = lokidb?.getCollection("media");
      let mItem: Media = mediaColl.findOne({ _id: mediaID });

      if (mItem) {
        setHead && mediaListHead.set(mItem);
        setCurrent && currentMedia.set(mItem);
      }

      fetchGraphQL<GetMediaQueryData, GetMediaQueryVars>(getMediaQuery, {
        mediaID
      }).then((res) => {
        if (res.getMedia) {
          mItem = mItem || mediaColl.findOne({ _id: res.getMedia._id });

          mItem = mItem
            ? mediaColl.update({ ...mItem, ...res.getMedia })
            : mediaColl.insert(res.getMedia);

          setHead && mediaListHead.set(mItem);
          setCurrent && currentMedia.set(res.getMedia);
        }
      });
    },
    getCollections: () => {
      const mediaColl = lokidb?.getCollection("media");
      const playlistsColl = lokidb?.getCollection("playlists");

      if (mediaColl) {
        collections.set(
          mediaColl.find({
            $or: [{ mediaType: MediaType.Playlist }, { mediaType: MediaType.Collection }]
          })
        );

        fetchGraphQL<GetMediaByTypeQueryData, GetMediaByTypeQueryVars>(getMediaByTypeQuery, {
          mediaType: [MediaType.Playlist, MediaType.Collection]
        }).then((res) => {
          if (res) {
            res.getMediaByType.forEach((c) => {
              const mItem: Media = mediaColl.findOne({ _id: c._id });
              mItem ? mediaColl.update({ ...mItem, ...c }) : mediaColl.insert(c);
              playlistsColl.insert({ _id: c._id, name: c.name, items: [] });
            });
            collections.set(res.getMediaByType);
          }
        });
      }
    },
    getPlaylists: () => {
      const mediaColl = lokidb?.getCollection("media");
      const playlistsColl = lokidb?.getCollection("playlists");

      if (mediaColl) {
        const pLists = mediaColl.find({ mediaType: MediaType.Playlist });
        playlists.set({ data: pLists, fetching: true });
      }

      fetchGraphQL<GetMediaByTypeQueryData, GetMediaByTypeQueryVars>(getMediaByTypeQuery, {
        mediaType: [MediaType.Playlist]
      })
        .then((res) => {
          if (res) {
            res.getMediaByType.forEach((p) => {
              const mItem: Media = mediaColl.findOne({ _id: p._id });
              mItem ? mediaColl.update({ ...mItem, ...p }) : mediaColl.insert(p);
              playlistsColl.insert({ _id: p._id, name: p.name, items: [] });
            });

            playlists.set({ data: res.getMediaByType, fetching: false });
            lokidb.saveDatabase();
          }
        })
        .catch(() => {
          playlists.update((list) => ({ ...list, fetching: false }));
        });
    },
    refreshPlaylists: () => {
      const mediaColl = lokidb?.getCollection("media");

      if (mediaColl) {
        const pLists = mediaColl.find({ mediaType: MediaType.Playlist });
        playlists.set({ data: pLists, fetching: true });
      }

      fetchGraphQL<GetMediaByTypeQueryData, GetMediaByTypeQueryVars>(getMediaByTypeQuery, {
        mediaType: [MediaType.Playlist]
      }).then((res) => {
        if (res) {
          playlists.set({ data: res.getMediaByType, fetching: false });
          lokidb.saveDatabase();
        }
      });
    },
    getPlaylistMedia: (vars: GetPlaylistMediaVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const playlistsColl = lokidb?.getCollection("playlists");

      if (mediaColl && playlistsColl) {
        let pList: LocalPlaylist | null = playlistsColl.findOne({
          _id: vars.playlist.id
        });

        if (!vars.mediaID) {
          mediaList.set({ data: [], fetching: true });
          database.getMedia(vars.playlist.id, false, true);
          isPlaylistEnd.set(false);
        }

        if (pList) {
          const changeListExists = pList.items.length && vars.mediaID === "";
          mediaList.set({
            data: resolveMedia(vars.playlist.id),
            fetching: !changeListExists
          });

          if (changeListExists) return;
        } else {
          pList = playlistsColl.insert({
            _id: vars.playlist.id,
            name: vars.playlist.name,
            items: []
          });

          lokidb.saveDatabase();

          mediaList.set({ data: [], fetching: true });
        }

        if ([IDQuickPlay].includes(vars.playlist.id)) {
          mediaList.set({
            data: resolveMedia(vars.playlist.id),
            fetching: false
          });

          return;
        }

        fetchGraphQL<GetPlaylistMediaData, GetPlaylistMediaVars>(getPlaylistMediaQuery, vars)
          .then((res) => {
            if (res) {
              const mHead = get(mediaListHead);

              isPlaylistEnd.set(res.getPlaylistMedia.length === 0);

              res.getPlaylistMedia.forEach((m) => {
                const mItem: Media = mediaColl.findOne({ _id: m._id });

                mItem ? mediaColl.update({ ...mItem, ...m }) : mediaColl.insert(m);

                pList && !pList.items.find((itm) => itm === m._id) && pList.items.push(m._id);
              });

              playlistsColl.update(pList);
              lokidb.saveDatabase();

              mediaList.set({
                data: resolveMedia(
                  [IDAlbums, IDLibrary].includes(vars.playlist.id) ? vars.playlist.id : mHead._id
                ),
                fetching: false
              });
            }
          })
          .catch(() => {
            mediaList.update((list) => ({ ...list, fetching: false }));
          });
      }
    },
    refreshPlaylistMedia: (vars: GetPlaylistMediaVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const playlistsColl = lokidb?.getCollection("playlists");

      if (mediaColl && playlistsColl) {
        let pList: LocalPlaylist | null = playlistsColl.findOne({
          _id: vars.playlist.id
        });

        if (pList) {
          mediaList.set({
            data: resolveMedia(vars.playlist.id),
            fetching: false
          });

          if (pList.items.length) {
            mediaList.update((list) => ({ ...list, fetching: true }));

            fetchGraphQL<GetPlaylistMediaData, GetPlaylistMediaVars>(getPlaylistMediaQuery, {
              ...vars,
              limit: pList.items.length
            }).then((res) => {
              pList.items = [];

              res.getPlaylistMedia.forEach((m) => {
                const mItem: Media = mediaColl.findOne({ _id: m._id });

                mItem ? mediaColl.update({ ...mItem, ...m }) : mediaColl.insert(m);

                pList.items.push(m._id);
              });

              playlistsColl.update(pList);

              mediaList.set({
                data: resolveMedia(vars.playlist.id),
                fetching: false
              });

              lokidb.saveDatabase();
            });
          }
        }
      }
    },
    reorderPlaylist: (vars: ReorderPlaylistMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mItem: Media = mediaColl.findOne({ _id: vars.mediaID });
      const mutationsColl = lokidb?.getCollection("mutations");
      const playlistsColl = lokidb?.getCollection("playlists");

      let pList: LocalPlaylist | null = playlistsColl?.findOne({
        _id: vars.playlist.id
      });

      if (mItem && pList) {
        const mList = get(mediaList);
        const mItm = mList.data.find(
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
            playlistsColl.update(pList);

            mediaList.set({
              data: resolveMedia(vars.playlist.id),
              fetching: false
            });
          }
        }
      }

      fetchGraphQL<ReorderPlaylistMutationData, ReorderPlaylistMutationVars>(
        reorderPlaylistMutation,
        vars
      )
        .then((res) => {
          if (res) updateMedia(mItem, res.reorderPlaylist);

          lokidb.saveDatabase();
        })
        .catch(() => {
          if (mutationsColl)
            mutationsColl.insert({
              _id: nanoid(10),
              query: reorderPlaylistMutation,
              vars
            });
        });
    },
    reorderQuickPlay: (vars: ReorderQuickPlayVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mItem: Media = mediaColl.findOne({ _id: vars.mediaID });
      const playlistsColl = lokidb?.getCollection("playlists");

      let pList: LocalPlaylist | null = playlistsColl?.findOne({
        _id: IDQuickPlay
      });

      if (mItem && pList) {
        const itmIdx = pList.items.findIndex((itm) => itm === vars.mediaID);

        if (vars.destinationIdx > -1 && itmIdx > -1) {
          pList.items.splice(vars.destinationIdx, 0, pList.items.splice(itmIdx, 1)[0]);
          playlistsColl.update(pList);

          mediaList.set({
            data: resolveMedia(IDQuickPlay),
            fetching: false
          });
        }
      }
    },
    changeRating: (vars: ChangeRatingMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mItem: Media = mediaColl?.findOne({ _id: vars.mediaID });
      const mutationsColl = lokidb?.getCollection("mutations");

      if (mItem) updateMedia(mItem, { ...mItem, rating: vars.rating });

      fetchGraphQL<ChangeRatingMutationData, ChangeRatingMutationVars>(changeRatingMutation, vars)
        .then((res) => {
          if (res) updateMedia(mItem, res.changeRating);
        })
        .catch(() => {
          if (mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: changeRatingMutation,
              vars
            });
            lokidb.saveDatabase();
          }
        });
    },
    deleteMedia: (vars: DeleteMediaMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const playlistsColl = lokidb?.getCollection("playlists");
      const mutationsColl = lokidb?.getCollection("mutations");

      let pLists: LocalPlaylist[] | null = playlistsColl?.find({});

      vars.mediaID.forEach((mID) => mediaColl?.findAndRemove({ _id: mID }));

      pLists.forEach((pList) => {
        pList.items = pList.items.filter((itm) => !vars.mediaID.includes(itm));

        playlistsColl.update(pList);
      });

      lokidb.saveDatabase((err) => {
        if (!err) {
          mediaList.update((list) => ({
            ...list,
            data: resolveMedia(get(playlist).id)
          }));
        }
      });

      fetchGraphQL<DeleteMediaMutationData, DeleteMediaMutationVars>(deleteMediaMutation, vars)
        .then(() => {})
        .catch(() => {
          if (mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: deleteMediaMutation,
              vars
            });
            lokidb.saveDatabase();
          }
        });
    },
    addBookmark: (vars: AddBookmarkMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mItem: Media = mediaColl?.findOne({ _id: vars.mediaID });
      const mutationsColl = lokidb?.getCollection("mutations");

      if (mItem && !vars.ytID) {
        const nBookmarks = mItem.bookmarks.slice();
        nBookmarks.push({ note: vars.note, time: vars.time });

        updateMedia(mItem, { ...mItem, bookmarks: nBookmarks });
      }

      fetchGraphQL<AddBookmarkMutationData, AddBookmarkMutationVars>(addBookmarkMutation, vars)
        .then((res) => {
          if (res) updateMedia(mItem, res.addBookmark);
        })
        .catch(() => {
          if (mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: addBookmarkMutation,
              vars
            });
            lokidb.saveDatabase();
          }
        });
    },
    removeBookmark: (vars: RemoveBookmarkMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mItem: Media = mediaColl?.findOne({ _id: vars.mediaID });
      const mutationsColl = lokidb?.getCollection("mutations");

      if (mItem) {
        const nBookmarks = mItem.bookmarks.filter((b) => b.time !== vars.time);

        updateMedia(mItem, { ...mItem, bookmarks: nBookmarks });
      }

      fetchGraphQL<RemoveBookmarkMutationData, RemoveBookmarkMutationVars>(
        removeBookmarkMutation,
        vars
      )
        .then((res) => {
          if (res) updateMedia(mItem, res.removeBookmark);
        })
        .catch(() => {
          if (mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: removeBookmarkMutation,
              vars
            });
            lokidb.saveDatabase();
          }
        });
    },
    getUsers: () => {
      const usersColl = lokidb?.getCollection("users");

      if (usersColl) {
        const uList = usersColl.find({});
        usersList.set({ data: uList, fetching: true });
      }

      fetchGraphQL<GetUsersData, {}>(getUsersQuery, {}).then((res) => {
        if (res) {
          usersColl.findAndRemove({});
          lokidb.saveDatabase((err) => {
            if (!err) {
              usersColl.insert(res.getUsers);
              usersList.set({ data: res.getUsers, fetching: false });

              lokidb.saveDatabase();
            }
          });
        }
      });
    },
    addCollection: (vars: AddToCollectionMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const playlistsColl = lokidb?.getCollection("playlists");
      const mutationsColl = lokidb?.getCollection("mutations");

      let pList: LocalPlaylist | null = playlistsColl?.findOne({
        _id: vars.collectionID
      });

      vars.mediaID.forEach((mID) => {
        const mItem: Media = mediaColl.findOne({ _id: mID });

        if (mItem) {
          updateMedia(mItem, {
            ...mItem,
            parents: mItem.parents.filter((p) => p.parent._id !== mID)
          });
        }
      });

      if (pList) {
        vars.position === CollectionPositionType.Front
          ? pList.items.unshift(...vars.mediaID)
          : pList.items.push(...vars.mediaID);

        playlistsColl.update(pList);
        lokidb.saveDatabase((err) => {
          if (!err) {
            if (get(playlist).id === vars.collectionID) {
              mediaList.update((list) => ({
                ...list,
                data: resolveMedia(vars.collectionID)
              }));
            }
          }
        });
      }

      fetchGraphQL<AddToCollectionMutationData, AddToCollectionMutationVars>(
        addToCollectionMutation,
        vars
      )
        .then((res) => {
          if (res) {
            res.addToCollection.forEach((m) => {
              const mItem: Media = mediaColl?.findOne({ _id: m._id });
              if (mItem) updateMedia(mItem, m);
            });
          }
        })
        .catch(() => {
          if (mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: addToCollectionMutation,
              vars
            });
            lokidb.saveDatabase();
          }
        });
    },
    deleteCollection: (vars: DeleteCollectionMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const playlistsColl = lokidb?.getCollection("playlists");
      const mutationsColl = lokidb?.getCollection("mutations");

      let pList: LocalPlaylist | null = playlistsColl?.findOne({
        _id: vars.collectionID
      });

      if (pList) {
        pList.items = pList.items.filter((itm) => !vars.mediaID.includes(itm));

        playlistsColl.update(pList);
        lokidb.saveDatabase((err) => {
          if (!err) {
            if (get(playlist).id === vars.collectionID) {
              mediaList.update((list) => ({
                ...list,
                data: resolveMedia(vars.collectionID)
              }));
            }
          }
        });
      }

      if (vars.collectionID === IDQuickPlay) return;

      fetchGraphQL<DeleteCollectionMutationData, DeleteCollectionMutationVars>(
        deleteCollectionMutation,
        vars
      )
        .then((res) => {
          if (res)
            res.deleteCollection.forEach((m) => {
              const mItem: Media = mediaColl.findOne({ _id: m._id });
              if (mItem) updateMedia(mItem, m);
            });
        })
        .catch(() => {
          if (mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: deleteCollectionMutation,
              vars
            });
            lokidb.saveDatabase();
          }
        });
    },
    updateMedia: (vars: UpdateMediaMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mutationsColl = lokidb?.getCollection("mutations");

      const parseVal = (val: unknown) => {
        const dateFormats = [
          moment.ISO_8601,
          "MM/DD/YYYY",
          "DD/MM/YYYY",
          "YYYY-MM-DD",
          "YYYY.MM.DD"
        ];

        if (val === "") return val;
        else if (typeof val === "string") {
          if (!isNaN(Number(val)) && !isNaN(parseFloat(val))) return parseInt(val);
          else if (moment(val as MomentInput, dateFormats, true).isValid()) return new Date(val);
        }

        return val;
      };

      if (mediaColl) {
        vars.mediaID.forEach((mID) => {
          const mItem: Media = mediaColl.findOne({ _id: mID });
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

          updateMedia(mItem, {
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
            if (res)
              res.updateMedia.forEach((m) => {
                const mItem: Media = mediaColl.findOne({ _id: m._id });

                updateMedia(mItem, m);
              });
          })
          .catch(() => {
            if (mutationsColl) {
              mutationsColl.insert({
                _id: nanoid(10),
                query: updateMediaMutation,
                vars
              });
              lokidb.saveDatabase();
            }
          });
      }
    },
    addQuickPlay: (vars: QuickAddVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const playlistsColl = lokidb?.getCollection("playlists");

      let pList: LocalPlaylist | null = playlistsColl?.findOne({
        _id: IDQuickPlay
      });

      vars.mediaID.forEach((mID) => {
        const mItem: Media = mediaColl.findOne({ _id: mID });

        if (mItem) {
          updateMedia(mItem, {
            ...mItem,
            parents: mItem.parents.filter((p) => p.parent._id !== mID)
          });
        }
      });

      if (pList) {
        pList.items.unshift(...vars.mediaID);

        playlistsColl.update(pList);
        lokidb.saveDatabase((err) => {
          if (!err) {
            if (get(playlist).id === IDQuickPlay) {
              mediaList.update((list) => ({
                ...list,
                data: resolveMedia(IDQuickPlay)
              }));
            }
          }
        });
      }
    },
    addPlay: (vars: AddPlayMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mutationsColl = lokidb?.getCollection("mutations");
      const mItem: Media = mediaColl?.findOne({ _id: vars.mediaID });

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

        updateMedia(mItem, {
          ...mItem,
          metadata: nMeta
        });
      }

      fetchGraphQL<AddPlayMutationData, AddPlayMutationVars>(addPlayMutation, vars)
        .then((res) => {
          if (res) updateMedia(mItem, res.addPlay);
        })
        .catch(() => {
          if (mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: addPlayMutation,
              vars
            });
            lokidb.saveDatabase();
          }
        });
    },
    setPermissions: (vars: SetPermissionsMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mutationsColl = lokidb?.getCollection("mutations");

      fetchGraphQL<SetPermissionsMutationData, SetPermissionsMutationVars>(
        setPermissionsMutation,
        vars
      )
        .then((res) => {
          if (res && mediaColl) {
            res.setPermissions.forEach((m) => {
              const mItem: Media = mediaColl.findOne({ _id: m._id });
              if (mItem) updateMedia(mItem, m);
            });
          }
        })
        .catch(() => {
          if (mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: setPermissionsMutation,
              vars
            });
            lokidb.saveDatabase();
          }
        });
    },
    addPlaylist: (vars: AddPlaylistMutationVars) => {
      const mutationsColl = lokidb?.getCollection("mutations");

      fetchGraphQL<AddPlaylistMutationData, AddPlaylistMutationVars>(addPlaylistMutation, vars)
        .then((res) => {
          if (res) database.getCollections();
        })
        .catch(() => {
          if (mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: addPlaylistMutation,
              vars
            });
            lokidb.saveDatabase();
          }
        });
    },
    addMedia: (vars: AddMediaMutationVars) => {
      fetchGraphQL<AddMediaMutationData, AddMediaMutationVars>(addMediaMutation, vars).then(
        (res) => {
          if (res && vars.testRun && typeof window.api !== "undefined")
            window.api.invokeSaveTestRun(res.addMedia);
        }
      );
    },
    searchMedia: (vars: GetSearchResultsQueryVars) => {
      const mediaColl = lokidb?.getCollection("media");

      if (mediaColl) {
        if (!vars.offset) {
          const mItems = mediaColl.find({ name: vars.query });

          searchList.set({ data: mItems, fetching: false });
        }

        searchList.update((list) => ({ ...list, fetching: true }));
        fetchGraphQL<GetSearchResultsQueryData, GetSearchResultsQueryVars>(
          getSearchResultsQuery,
          vars
        )
          .then((res) => {
            if (res) {
              res.search.forEach((m) => {
                const mItem: Media = mediaColl.findOne({ _id: m._id });

                mItem ? mediaColl.update({ ...mItem, ...m }) : mediaColl.insert(m);
              });

              searchList.update((list) => ({
                data: [...new Map([...list.data, ...res.search].map((m) => [m._id, m])).values()],
                fetching: false
              }));

              lokidb.saveDatabase();
            }
          })
          .catch(() => {
            searchList.update((list) => ({ ...list, fetching: false }));
          });
      }
    },
    getLocalMedia: (lID: string): Media | null => {
      if (lokidb) {
        const local = lokidb.getCollection("local");

        const mItem = local.find({ _id: lID });
        if (mItem.length > 0) return mItem[0];
      }

      return null;
    },
    addLocalMedia: (lMedia: Media) => {
      const local = lokidb?.getCollection("local");

      if (local) {
        const mItem = local.find({ _id: lMedia._id });

        if (mItem.length < 1) {
          local.insert(lMedia);
          lokidb.saveDatabase();
        }
      }
    },
    sendOfflineMutations: () => {
      if (!navigator.onLine) return;

      const mutationsColl = lokidb?.getCollection("mutations");
      let mutations: MediaMutationItem[] = mutationsColl.find({});

      const processMutations = async () => {
        for (const mutation of mutations) {
          const res = await fetchGraphQL(mutation.query, mutation.vars);

          try {
            if (res) {
              mutationsColl.remove(mutation);
              lokidb.saveDatabase();
            }
          } catch (e) {
            return;
          }
        }
      };

      processMutations();
    },
    isLocal: (mid: string) => {
      const mediaColl = lokidb?.getCollection("media");

      if (mediaColl) {
        const mItem: Media = mediaColl.findOne({ _id: mid });

        if (mItem) {
          const mediaUri = mItem.metadata.find((m) => m.name === "location")?.value;

          if (mItem.localLocation) return true;

          if (mediaUri) {
            const fileName = mediaUri.split("/").slice(-1)[0];
            Filesystem.stat({
              path: fileName,
              directory: Directory.Documents
            })
              .then(() => {
                updateMedia(mItem, {
                  ...mItem,
                  localLocation: fileName
                });
              })
              .catch(() => {});
          }
        }
      }

      return false;
    },
    getLocalFilename: (mid: string) => {
      const mediaColl = lokidb?.getCollection("media");

      if (mediaColl) {
        const mItem: Media = mediaColl.findOne({ _id: mid });
        if (mItem && mItem.localLocation) return mItem.localLocation;
      }

      return "";
    }
  };
};

export const database = createDatabase();
export const player = createPlayer();
