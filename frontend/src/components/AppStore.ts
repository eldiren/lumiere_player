import Loki from "lokijs";
import LokiIndexedAdapter from "lokijs/src/loki-indexed-adapter";
import { writable, get } from "svelte/store";
import type { Client } from "urql";
import type { NavNotification } from "../interfaces/navnotification";
import moment from "moment";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { nanoid } from "nanoid";
import type { GetUserInfoData, GetUserInfoVars } from "../interfaces/user";
import { getUserInfoQuery } from "../graphql";

import type {
  GetUsersData,
  SetPermissionsMutationData,
  SetPermissionsMutationVars,
  User,
} from "../interfaces/user";

import {
  getCollectionsQuery,
  getMediaQuery,
  getPlaylistsQuery,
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
  getSearchResultsQuery,
} from "../graphql";

import {
  type GetCollectionsQueryData,
  type GetCollectionsQueryVars,
  type GetMediaQueryData,
  type GetMediaQueryVars,
  type GetPlaylistsData,
  type GetPlaylistsVars,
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
  type MediaMutationItem,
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

export const playing = writable(false);
export const vol = writable(0.3);
export const muted = writable(false);
export const currentTime = writable(0);
export const toggleFullscreen = writable(false);
export const togglePip = writable(false);
export const duration = writable(0);
export const togglePlay = writable(false);
export const appDrawerOpen = writable(false);
export const notificationDrawerOpen = writable(false);
export const isPlaylistEnd = writable(false);
export const playbackSpeed = writable(1);
export const apiUrl = writable(localStorage.getItem("apiUrl") || "");

export const playlists = writable<{ data: Media[]; fetching: boolean }>({
  data: [],
  fetching: false,
});

export const mediaList = writable<{ data: Media[]; fetching: boolean }>({
  data: [],
  fetching: false,
});

export const searchList = writable<{ data: Media[]; fetching: boolean }>({
  data: [],
  fetching: false,
});

export const usersList = writable<{ data: User[]; fetching: boolean }>({
  data: [],
  fetching: false,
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
    },
  };
})();

export const playlist = writable<PlaylistClient>({
  id: IDLibrary,
  name: "Library",
  mediaType: MediaType.Playlist,
  offsetID: "",
});

export const currentUser = writable<User>({
  _id: "",
} as User);

export const getUserInfo = (client: Client) => {
  const cuser = get(currentUser)

  if (cuser._id) {
    client
      .query<GetUserInfoData, GetUserInfoVars>(getUserInfoQuery, {id: cuser._id, username: cuser.username})
      .toPromise()
      .then((res) => {
        if (res.data) {
          currentUser.set(res.data.getUserInfo);
          localStorage.setItem(
            "user",
            JSON.stringify({ ...res.data.getUserInfo })
          );
        }
      });
  }
}
const createDatabase = () => {
  const { set, subscribe } = writable<{
    db: Loki | null;
    initialized: boolean;
  }>({ db: null, initialized: false });

  let adapter = new LokiIndexedAdapter("loki");

  const lokidb = new Loki("db.json", {
    autosave: true,
    autosaveInterval: 5000,
    adapter,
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
            items: [],
          },
          {
            _id: IDAlbums,
            name: "Albums",
            items: [],
          },
          {
            _id: IDQuickPlay,
            name: "Quick Play",
            items: [],
          },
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

      get(currentMedia)._id === mItem._id &&
        currentMedia.set({ ...mItem, ...uItem });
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
        _id: pID,
      });

      if (pList)
        pList.items.forEach((id) => {
          let mItem: Media = mediaColl.findOne({ _id: id });

          mItem && mItems.push(mItem);
        });

      return mItems;
    }
  };

  return {
    subscribe,
    resetStore: (client: Client) => {
      const mediaColl = lokidb?.getCollection("media");
      const localColl = lokidb?.getCollection("local");
      const usersColl = lokidb?.getCollection("users");
      const playlistsColl = lokidb?.getCollection("playlists");

      if (lokidb.getCollection("media")) mediaColl.findAndRemove({});
      if (lokidb.getCollection("local")) localColl.findAndRemove({});
      if (lokidb.getCollection("users")) {
        usersColl.findAndRemove({});
        database.getUsers(client);
      }
      if (lokidb.getCollection("playlists")) {
        playlistsColl.findAndRemove({});

        playlistsColl.insert([
          {
            _id: IDLibrary,
            name: "Library",
            items: [],
          },
          {
            _id: IDAlbums,
            name: "Albums",
            items: [],
          },
          {
            _id: IDQuickPlay,
            name: "Videos",
            items: [],
          },
        ]);

        lokidb.saveDatabase();

        database.getCollections(client);
        database.getPlaylists(client);
      }
    },
    addStorageMedia: (mID: string, loc: string) => {
      const mediaColl = lokidb?.getCollection("media");

      if (mediaColl) {
        const mItem: Media = mediaColl.findOne({ _id: mID });

        if (loc && mItem) {
          updateMedia(mItem, {
            ...mItem,
            localLocation: loc,
          });
        }

        lokidb.saveDatabase();
      }
    },
    getMedia: (
      client: Client,
      mediaID: string,
      setCurrent = false,
      setHead = false
    ) => {
      const mediaColl = lokidb?.getCollection("media");
      let mItem: Media = mediaColl.findOne({ _id: mediaID });

      if (mItem) {
        setHead && mediaListHead.set(mItem);
        setCurrent && currentMedia.set(mItem);
      }

      client
        .query<GetMediaQueryData, GetMediaQueryVars>(getMediaQuery, {
          mediaID,
        })
        .toPromise()
        .then((res) => {
          if (res.data?.getMedia) {
            mItem = mItem || mediaColl.findOne({ _id: res.data.getMedia._id });

            mItem = mItem
              ? mediaColl.update({ ...mItem, ...res.data.getMedia })
              : mediaColl.insert(res.data.getMedia);

            setHead && mediaListHead.set(mItem);
            setCurrent && currentMedia.set(res.data.getMedia);
          }
        });
    },
    getCollections: (client: Client) => {
      const mediaColl = lokidb?.getCollection("media");
      const playlistsColl = lokidb?.getCollection("playlists");

      if (mediaColl) {
        collections.set(
          mediaColl.find({
            $or: [
              { mediaType: MediaType.Playlist },
              { mediaType: MediaType.Collection },
            ],
          })
        );

        client
          .query<GetCollectionsQueryData, GetCollectionsQueryVars>(
            getCollectionsQuery,
            {}
          )
          .toPromise()
          .then((res) => {
            if (res.data) {
              res.data.getCollections.forEach((c) => {
                const mItem: Media = mediaColl.findOne({ _id: c._id });
                mItem
                  ? mediaColl.update({ ...mItem, ...c })
                  : mediaColl.insert(c);
                playlistsColl.insert({ _id: c._id, name: c.name, items: [] });
              });
              collections.set(res.data.getCollections);
            }
          });
      }
    },
    getPlaylists: (client: Client) => {
      const mediaColl = lokidb?.getCollection("media");
      const playlistsColl = lokidb?.getCollection("playlists");

      if (mediaColl) {
        const pLists = mediaColl.find({ mediaType: MediaType.Playlist });
        playlists.set({ data: pLists, fetching: true });
      }

      client
        .query<GetPlaylistsData, GetPlaylistsVars>(getPlaylistsQuery, {})
        .toPromise()
        .then((res) => {
          if (res.data) {
            res.data.getPlaylists.forEach((p) => {
              const mItem: Media = mediaColl.findOne({ _id: p._id });
              mItem
                ? mediaColl.update({ ...mItem, ...p })
                : mediaColl.insert(p);
              playlistsColl.insert({ _id: p._id, name: p.name, items: [] });
            });

            playlists.set({ data: res.data.getPlaylists, fetching: false });
            lokidb.saveDatabase();
          }

          if (res.error) {
            playlists.update((list) => ({ ...list, fetching: false }));
          }
        });
    },
    refreshPlaylists: (client: Client) => {
      const mediaColl = lokidb?.getCollection("media");

      if (mediaColl) {
        const pLists = mediaColl.find({ mediaType: MediaType.Playlist });
        playlists.set({ data: pLists, fetching: true });
      }

      client
        .query<GetPlaylistsData, GetPlaylistsVars>(
          getPlaylistsQuery,
          {},
          { requestPolicy: "network-only" }
        )
        .toPromise()
        .then((res) => {
          if (res.data) {
            playlists.set({ data: res.data.getPlaylists, fetching: false });
            lokidb.saveDatabase();
          }
        });
    },
    getPlaylistMedia: (client: Client, vars: GetPlaylistMediaVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const playlistsColl = lokidb?.getCollection("playlists");

      if (mediaColl && playlistsColl) {
        let pList: LocalPlaylist | null = playlistsColl.findOne({
          _id: vars.playlist.id,
        });

        if (!vars.mediaID) {
          mediaList.set({ data: [], fetching: true });
          database.getMedia(client, vars.playlist.id, false, true);
          isPlaylistEnd.set(false);
        }

        if (pList) {
          const changeListExists = pList.items.length && vars.mediaID === "";
          mediaList.set({
            data: resolveMedia(vars.playlist.id),
            fetching: !changeListExists,
          });

          if (changeListExists) return;
        } else {
          pList = playlistsColl.insert({
            _id: vars.playlist.id,
            name: vars.playlist.name,
            items: [],
          });

          lokidb.saveDatabase();

          mediaList.set({ data: [], fetching: true });
        }

        if ([IDQuickPlay].includes(vars.playlist.id)) {
          mediaList.set({
            data: resolveMedia(vars.playlist.id),
            fetching: false,
          });

          return;
        }

        client
          .query<GetPlaylistMediaData, GetPlaylistMediaVars>(
            getPlaylistMediaQuery,
            vars,
            { requestPolicy: "network-only" }
          )
          .toPromise()
          .then((res) => {
            if (res.data) {
              const mHead = get(mediaListHead);

              isPlaylistEnd.set(res.data.getPlaylistMedia.length === 0);

              res.data.getPlaylistMedia.forEach((m) => {
                const mItem: Media = mediaColl.findOne({ _id: m._id });

                mItem
                  ? mediaColl.update({ ...mItem, ...m })
                  : mediaColl.insert(m);

                !pList.items.find((itm) => itm === m._id) &&
                  pList.items.push(m._id);
              });

              playlistsColl.update(pList);
              lokidb.saveDatabase();

              mediaList.set({
                data: resolveMedia(
                  [IDAlbums, IDLibrary].includes(vars.playlist.id)
                    ? vars.playlist.id
                    : mHead._id
                ),
                fetching: false,
              });
            }

            if (res.error) {
              mediaList.update((list) => ({ ...list, fetching: false }));
            }
          });
      }
    },
    refreshPlaylistMedia: (client: Client, vars: GetPlaylistMediaVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const playlistsColl = lokidb?.getCollection("playlists");

      if (mediaColl && playlistsColl) {
        let pList: LocalPlaylist | null = playlistsColl.findOne({
          _id: vars.playlist.id,
        });

        if (pList) {
          mediaList.set({
            data: resolveMedia(vars.playlist.id),
            fetching: false,
          });

          if (pList.items.length) {
            mediaList.update((list) => ({ ...list, fetching: true }));

            client
              .query<GetPlaylistMediaData, GetPlaylistMediaVars>(
                getPlaylistMediaQuery,
                { ...vars, limit: pList.items.length },
                { requestPolicy: "network-only" }
              )
              .toPromise()
              .then((res) => {
                pList.items = [];

                res.data.getPlaylistMedia.forEach((m) => {
                  const mItem: Media = mediaColl.findOne({ _id: m._id });

                  mItem
                    ? mediaColl.update({ ...mItem, ...m })
                    : mediaColl.insert(m);

                  pList.items.push(m._id);
                });

                playlistsColl.update(pList);

                mediaList.set({
                  data: resolveMedia(vars.playlist.id),
                  fetching: false,
                });

                lokidb.saveDatabase();
              });
          }
        }
      }
    },
    reorderPlaylist: (client: Client, vars: ReorderPlaylistMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mItem: Media = mediaColl.findOne({ _id: vars.mediaID });
      const mutationsColl = lokidb?.getCollection("mutations");
      const playlistsColl = lokidb?.getCollection("playlists");

      let pList: LocalPlaylist | null = playlistsColl?.findOne({
        _id: vars.playlist.id,
      });

      if (mItem && pList) {
        const mList = get(mediaList);
        const mItm = mList.data.find(
          (m) =>
            m.parents.filter(
              (p) =>
                p.parent._id === vars.playlist.id &&
                p.order === vars.destinationOrder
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
              fetching: false,
            });
          }
        }
      }

      client
        .mutation<ReorderPlaylistMutationData, ReorderPlaylistMutationVars>(
          reorderPlaylistMutation,
          vars
        )
        .toPromise()
        .then((res) => {
          if (res.data) updateMedia(mItem, res.data.reorderPlaylist);

          if (res.error && mutationsColl)
            mutationsColl.insert({
              _id: nanoid(10),
              query: reorderPlaylistMutation,
              vars,
            });
          lokidb.saveDatabase();
        });
    },
    reorderQuickPlay: (vars: ReorderQuickPlayVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mItem: Media = mediaColl.findOne({ _id: vars.mediaID });
      const playlistsColl = lokidb?.getCollection("playlists");

      let pList: LocalPlaylist | null = playlistsColl?.findOne({
        _id: IDQuickPlay,
      });

      if (mItem && pList) {
        const itmIdx = pList.items.findIndex((itm) => itm === vars.mediaID);

        if (vars.destinationIdx > -1 && itmIdx > -1) {
          pList.items.splice(
            vars.destinationIdx,
            0,
            pList.items.splice(itmIdx, 1)[0]
          );
          playlistsColl.update(pList);

          mediaList.set({
            data: resolveMedia(IDQuickPlay),
            fetching: false,
          });
        }
      }
    },
    changeRating: (client: Client, vars: ChangeRatingMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mItem: Media = mediaColl?.findOne({ _id: vars.mediaID });
      const mutationsColl = lokidb?.getCollection("mutations");

      if (mItem) updateMedia(mItem, { ...mItem, rating: vars.rating });

      client
        .mutation<ChangeRatingMutationData, ChangeRatingMutationVars>(
          changeRatingMutation,
          vars
        )
        .toPromise()
        .then((res) => {
          if (res.data) updateMedia(mItem, res.data.changeRating);

          if (res.error && mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: changeRatingMutation,
              vars,
            });
            lokidb.saveDatabase();
          }
        });
    },
    deleteMedia: (client: Client, vars: DeleteMediaMutationVars) => {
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
            data: resolveMedia(get(playlist).id),
          }));
        }
      });

      client
        .mutation<DeleteMediaMutationData, DeleteMediaMutationVars>(
          deleteMediaMutation,
          vars
        )
        .toPromise()
        .then((res) => {
          if (res.error && mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: deleteMediaMutation,
              vars,
            });
            lokidb.saveDatabase();
          }
        });
    },
    addBookmark: (client: Client, vars: AddBookmarkMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mItem: Media = mediaColl?.findOne({ _id: vars.mediaID });
      const mutationsColl = lokidb?.getCollection("mutations");

      if (mItem && !vars.ytID) {
        const nBookmarks = mItem.bookmarks.slice();
        nBookmarks.push({ note: vars.note, time: vars.time });

        updateMedia(mItem, { ...mItem, bookmarks: nBookmarks });
      }

      client
        .mutation<AddBookmarkMutationData, AddBookmarkMutationVars>(
          addBookmarkMutation,
          vars
        )
        .toPromise()
        .then((res) => {
          if (res.data) updateMedia(mItem, res.data.addBookmark);
          if (res.error && mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: addBookmarkMutation,
              vars,
            });
            lokidb.saveDatabase();
          }
        });
    },
    removeBookmark: (client: Client, vars: RemoveBookmarkMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mItem: Media = mediaColl?.findOne({ _id: vars.mediaID });
      const mutationsColl = lokidb?.getCollection("mutations");

      if (mItem) {
        const nBookmarks = mItem.bookmarks.filter((b) => b.time !== vars.time);

        updateMedia(mItem, { ...mItem, bookmarks: nBookmarks });
      }

      client
        .mutation<RemoveBookmarkMutationData, RemoveBookmarkMutationVars>(
          removeBookmarkMutation,
          vars
        )
        .toPromise()
        .then((res) => {
          if (res.data) updateMedia(mItem, res.data.removeBookmark);

          if (res.error && mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: removeBookmarkMutation,
              vars,
            });
            lokidb.saveDatabase();
          }
        });
    },
    getUsers: (client: Client) => {
      const usersColl = lokidb?.getCollection("users");

      if (usersColl) {
        const uList = usersColl.find({});
        usersList.set({ data: uList, fetching: true });
      }

      client
        .query<GetUsersData>(getUsersQuery, {})
        .toPromise()
        .then((res) => {
          if (res.data) {
            usersColl.findAndRemove({});
            lokidb.saveDatabase((err) => {
              if (!err) {
                usersColl.insert(res.data.getUsers);
                usersList.set({ data: res.data.getUsers, fetching: false });

                lokidb.saveDatabase();
              }
            });
          }
        });
    },
    addCollection: (client: Client, vars: AddToCollectionMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const playlistsColl = lokidb?.getCollection("playlists");
      const mutationsColl = lokidb?.getCollection("mutations");

      let pList: LocalPlaylist | null = playlistsColl?.findOne({
        _id: vars.collectionID,
      });

      vars.mediaID.forEach((mID) => {
        const mItem: Media = mediaColl.findOne({ _id: mID });

        if (mItem) {
          updateMedia(mItem, {
            ...mItem,
            parents: mItem.parents.filter((p) => p.parent._id !== mID),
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
                data: resolveMedia(vars.collectionID),
              }));
            }
          }
        });
      }

      client
        .mutation<AddToCollectionMutationData, AddToCollectionMutationVars>(
          addToCollectionMutation,
          vars
        )
        .toPromise()
        .then((res) => {
          if (res.data) {
            res.data.addToCollection.forEach((m) => {
              const mItem: Media = mediaColl?.findOne({ _id: m._id });
              if (mItem) updateMedia(mItem, m);
            });
          }

          if (res.error && mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: addToCollectionMutation,
              vars,
            });
            lokidb.saveDatabase();
          }
        });
    },
    deleteCollection: (client: Client, vars: DeleteCollectionMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const playlistsColl = lokidb?.getCollection("playlists");
      const mutationsColl = lokidb?.getCollection("mutations");

      let pList: LocalPlaylist | null = playlistsColl?.findOne({
        _id: vars.collectionID,
      });

      if (pList) {
        pList.items = pList.items.filter((itm) => !vars.mediaID.includes(itm));

        playlistsColl.update(pList);
        lokidb.saveDatabase((err) => {
          if (!err) {
            if (get(playlist).id === vars.collectionID) {
              mediaList.update((list) => ({
                ...list,
                data: resolveMedia(vars.collectionID),
              }));
            }
          }
        });
      }

      if (vars.collectionID === IDQuickPlay) return;

      client
        .mutation<DeleteCollectionMutationData, DeleteCollectionMutationVars>(
          deleteCollectionMutation,
          vars
        )
        .toPromise()
        .then((res) => {
          if (res.data)
            res.data.deleteCollection.forEach((m) => {
              const mItem: Media = mediaColl.findOne({ _id: m._id });
              if (mItem) updateMedia(mItem, m);
            });

          if (res.error && mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: deleteCollectionMutation,
              vars,
            });
            lokidb.saveDatabase();
          }
        });
    },
    updateMedia: (client: Client, vars: UpdateMediaMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mutationsColl = lokidb?.getCollection("mutations");

      const parseVal = (val: any) => {
        var dateFormats = [
          moment.ISO_8601,
          "MM/DD/YYYY",
          "DD/MM/YYYY",
          "YYYY-MM-DD",
          "YYYY.MM.DD",
        ];

        if (val === "") val = val;
        else if (!isNaN(val)) val = parseInt(val);
        else if (moment(val, dateFormats, true).isValid()) val = new Date(val);

        return val;
      };

      if (mediaColl) {
        vars.mediaID.forEach((mID) => {
          const mItem: Media = mediaColl.findOne({ _id: mID });
          const nameIdx = vars.updates.findIndex((d) => d.name === "name");
          const tagsIdx = vars.updates.findIndex((d) => d.name === "tags");
          const descIdx = vars.updates.findIndex(
            (d) => d.name === "description"
          );
          const artIdx = vars.updates.findIndex((d) => d.name === "artwork");
          let nMeta = mItem.metadata.slice();

          for (let j = 0; j < vars.updates.length; j++) {
            let metaVal = {
              name: vars.updates[j].name,
              value: vars.updates[j].value,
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
                "kind",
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
            description:
              descIdx > -1 ? vars.updates[descIdx].value : mItem.description,
            artwork: artIdx > -1 ? vars.updates[artIdx].value : mItem.artwork,
            metadata: nMeta,
          });
        });

        client
          .mutation<UpdateMediaMutationData, UpdateMediaMutationVars>(
            updateMediaMutation,
            vars
          )
          .toPromise()
          .then((res) => {
            if (res.data)
              res.data.updateMedia.forEach((m) => {
                const mItem: Media = mediaColl.findOne({ _id: m._id });

                updateMedia(mItem, m);
              });

            if (res.error && mutationsColl) {
              mutationsColl.insert({
                _id: nanoid(10),
                query: updateMediaMutation,
                vars,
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
        _id: IDQuickPlay,
      });

      vars.mediaID.forEach((mID) => {
        const mItem: Media = mediaColl.findOne({ _id: mID });

        if (mItem) {
          updateMedia(mItem, {
            ...mItem,
            parents: mItem.parents.filter((p) => p.parent._id !== mID),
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
                data: resolveMedia(IDQuickPlay),
              }));
            }
          }
        });
      }
    },
    addPlay: (client: Client, vars: AddPlayMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mutationsColl = lokidb?.getCollection("mutations");
      const mItem: Media = mediaColl?.findOne({ _id: vars.mediaID });

      if (mItem) {
        let playCntIdx = mItem.metadata.findIndex(
          (m) => m.name === "playCount"
        );
        let playDateIdx = mItem.metadata.findIndex(
          (m) => m.name === "playDate"
        );

        let nMeta = mItem.metadata.slice();

        playCntIdx > -1
          ? (nMeta[playCntIdx].value = nMeta[playCntIdx].value + 1)
          : nMeta.push({ name: "playCount", value: 1 });
        playDateIdx > -1
          ? (nMeta[playDateIdx].value = new Date())
          : nMeta.push({ name: "playDate", value: new Date() });

        updateMedia(mItem, {
          ...mItem,
          metadata: nMeta,
        });
      }

      client
        .mutation<AddPlayMutationData, AddPlayMutationVars>(
          addPlayMutation,
          vars
        )
        .toPromise()
        .then((res) => {
          if (res.data) updateMedia(mItem, res.data.addPlay);
          if (res.error && mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: addPlayMutation,
              vars,
            });
            lokidb.saveDatabase();
          }
        });
    },
    setPermissions: (client: Client, vars: SetPermissionsMutationVars) => {
      const mediaColl = lokidb?.getCollection("media");
      const mutationsColl = lokidb?.getCollection("mutations");

      client
        .mutation<SetPermissionsMutationData, SetPermissionsMutationVars>(
          setPermissionsMutation,
          vars
        )
        .toPromise()
        .then((res) => {
          if (res.data && mediaColl) {
            res.data.setPermissions.forEach((m) => {
              const mItem: Media = mediaColl.findOne({ _id: m._id });
              if (mItem) updateMedia(mItem, m);
            });
          }

          if (res.error && mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: setPermissionsMutation,
              vars,
            });
            lokidb.saveDatabase();
          }
        });
    },
    addPlaylist: (client: Client, vars: AddPlaylistMutationVars) => {
      const mutationsColl = lokidb?.getCollection("mutations");

      client
        .mutation<AddPlaylistMutationData, AddPlaylistMutationVars>(
          addPlaylistMutation,
          vars
        )
        .toPromise()
        .then((res) => {
          if (res.data) database.getCollections(client);

          if (res.error && mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: addPlaylistMutation,
              vars,
            });
            lokidb.saveDatabase();
          }
        });
    },
    addMedia: (client: Client, vars: AddMediaMutationVars) => {
      client
        .mutation<AddMediaMutationData, AddMediaMutationVars>(
          addMediaMutation,
          vars
        )
        .toPromise()
        .then((_res) => { });
    },
    searchMedia: (client: Client, vars: GetSearchResultsQueryVars) => {
      const mediaColl = lokidb?.getCollection("media");

      if (mediaColl) {
        if (!vars.offset) {
          const mItems = mediaColl.find({ name: vars.query });

          searchList.set({ data: mItems, fetching: false });
        }

        searchList.update((list) => ({ ...list, fetching: true }));
        client
          .query<GetSearchResultsQueryData, GetSearchResultsQueryVars>(
            getSearchResultsQuery,
            vars
          )
          .toPromise()
          .then((res) => {
            if (res.data) {
              res.data.search.forEach((m) => {
                const mItem: Media = mediaColl.findOne({ _id: m._id });

                mItem
                  ? mediaColl.update({ ...mItem, ...m })
                  : mediaColl.insert(m);
              });

              searchList.update((list) => ({
                data: [
                  ...new Map(
                    [...list.data, ...res.data.search].map((m) => [m._id, m])
                  ).values(),
                ],
                fetching: false,
              }));

              lokidb.saveDatabase();
            }

            if (res.error)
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
    sendOfflineMutations: (client: Client) => {
      if (!navigator.onLine) return;

      const mutationsColl = lokidb?.getCollection("mutations");
      let mutations: MediaMutationItem[] = mutationsColl.find({});

      const processMutations = async () => {
        for (const mutation of mutations) {
          const res = await client
            .mutation(mutation.query, mutation.vars)
            .toPromise();

          if (res.data) {
            mutationsColl.remove(mutation);
            lokidb.saveDatabase();
          }

          if (res.error) return;
        }
      };

      processMutations();
    },
    isLocal: (mid: string) => {
      const mediaColl = lokidb?.getCollection("media");

      if (mediaColl) {
        const mItem: Media = mediaColl.findOne({ _id: mid });

        if (mItem) {
          const mediaUri = mItem.metadata.find(
            (m) => m.name === "location"
          )?.value;

          if (mItem.localLocation) return true;

          if (mediaUri) {
            const fileName = mediaUri.split("/").slice(-1)[0];
            Filesystem.stat({
              path: fileName,
              directory: Directory.Documents,
            })
              .then(() => {
                updateMedia(mItem, {
                  ...mItem,
                  localLocation: fileName,
                });
              })
              .catch(() => { });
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
    },
  };
};

export const database = createDatabase();
