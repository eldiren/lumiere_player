import { useEffect, useRef, useState } from "react";
import { useFetchGraphQL } from "@/hooks/useFetchGraphQL";
import { idFromFilename, listLocalMediaFiles, locationExists, objectId } from "@/utils";
import moment, { type MomentInput } from "moment";
import { useAppProvider } from "./AppProvider";
import NetInfo from "@react-native-community/netinfo";

import {
  addBookmarkMutation,
  addMediaMutation,
  addPlaylistMutation,
  addPlayMutation,
  addToCollectionMutation,
  changeRatingMutation,
  deleteCollectionMutation,
  deleteMediaMutation,
  getMediaByTypeQuery,
  getMediaQuery,
  getPlaylistMediaQuery,
  getSearchResultsQuery,
  getUsersQuery,
  removeBookmarkMutation,
  reorderPlaylistMutation,
  setPermissionsMutation,
  updateMediaMutation,
  getDeletedMediaQuery,
  restoreMediaMutation,
  emptyTrashMutation
} from "@/gql";

import Toast from "react-native-toast-message";

import {
  IDAlbums,
  IDLibrary,
  IDQuickPlay,
  IDTrash,
  MediaItemType,
  GetPlaylistMediaData,
  GetPlaylistMediaVars,
  GetDeletedMediaData,
  RestoreMediaVars,
  RestoreMediaData,
  EmptyTrashData,
  GetMediaByTypeQueryData,
  GetMediaByTypeQueryVars,
  AddPlayMutationData,
  AddPlayMutationVars,
  GetSearchResultsQueryData,
  GetSearchResultsQueryVars,
  AddToCollectionMutationData,
  AddToCollectionMutationVars,
  DeleteCollectionMutationVars,
  DeleteCollectionMutationData,
  MediaMutationItem,
  AddMediaMutationVars,
  AddMediaMutationData,
  AddPlaylistMutationData,
  AddPlaylistMutationVars,
  ReorderPlaylistMutationData,
  ReorderPlaylistMutationVars,
  LocalPlaylist,
  UpdateMediaMutationVars,
  GetMediaQueryData,
  GetMediaQueryVars,
  MediaUpdateType,
  UpdateMediaMutationData,
  QuickAddVars,
  SetPermissionsMutationVars,
  SetPermissionsMutationData,
  MediaType,
  CollectionPositionType,
  GetUsersData,
  User,
  AddBookmarkMutationData,
  AddBookmarkMutationVars,
  RemoveBookmarkMutationVars,
  DeleteMediaMutationData,
  DeleteMediaMutationVars,
  RemoveBookmarkMutationData,
  ReorderQuickPlayVars,
  ChangeRatingMutationVars,
  ChangeRatingMutationData
} from "@/interfaces/types";

// Upper bound on how many rows a pull-to-refresh re-requests. Refresh re-fetches the window the
// user has already paged in, which on a fully-synced playlist means everything: Road Music Mix
// (1924 rows) pulled 2.3 MB and ~3.6 s of fetch+parse on every pull. Past this cap we reconcile
// the top of the list and leave the rows below it cached; the cloud-sync button (limit 0) remains
// the way to reconcile a whole collection.
const REFRESH_MAX_ROWS = 200;

// Most items one updateMedia request names; see updateMedia. Matches the web and desktop
// clients.
const UPDATE_CHUNK = 20;

// Bulk list loads (paging, pull-to-refresh, full sync, search) upsert a whole response array in
// one synchronous pass. Loki emits "update" per document, and every mounted useStore() consumer
// registers its own listener, so refreshing a 1924-item playlist fired ~11.5k handler runs — each
// one an O(n) setData map plus a full-database serialize and a *synchronous* file write. Loki's
// throttledSaves cannot coalesce those, because lokiExpoAdapter writes with file.write() and calls
// back synchronously, so no save is ever still pending when the next one is requested. The result
// was gigabytes rewritten and the JS thread pegged for minutes on a single pull-to-refresh.
//
// Every bulk path already calls setData(...) itself once the pass finishes, so the per-document
// handler has nothing to add there — suppress it for the duration of a pass. Single-item paths
// (editing media, permissions, collection membership) have no setData of their own and still
// depend on the handler, so they deliberately stay outside this.
//
// Nothing saves explicitly here: the rows are a cache of the server, and the db is already
// configured with autosave on a 5s interval (AppProvider), which a bulk pass marks dirty. Saving
// per pass instead would put a full serialize of the whole database on every 10-row page-in while
// the user scrolls.
let bulkDepth = 0;

const runBulk = <T,>(fn: () => T): T => {
  bulkDepth++;

  try {
    return fn();
  } finally {
    bulkDepth--;
  }
};

export const useStore = () => {
  const [data, setData] = useState<MediaItemType[]>([]);
  const [usersList, setUsersList] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // true while grabbing the whole playlist/collection at once (limit === 0), distinct from paging.
  const [syncing, setSyncing] = useState(false);
  const [dataError, setDataError] = useState("");
  const finishedResults = useRef(false);
  const { fetchGraphQL, showAdultContent } = useFetchGraphQL();
  const mediaColl = useRef<Collection<MediaItemType> | null>(null);
  const localColl = useRef<Collection<any> | null>(null);
  const usersColl = useRef<Collection<User> | null>(null);
  const mutationsColl = useRef<Collection<MediaMutationItem> | null>(null);
  const playlistsColl = useRef<Collection<LocalPlaylist> | null>(null);

  const { lokidb, editMedia, setEditMedia, isOnline } = useAppProvider();

  useEffect(() => {
    if (!lokidb) return;

    mediaColl.current = lokidb.getCollection<MediaItemType>("media");
    localColl.current = lokidb.getCollection("local");
    usersColl.current = lokidb.getCollection<User>("users");
    playlistsColl.current = lokidb.getCollection<LocalPlaylist>("playlists");
    mutationsColl.current = lokidb.getCollection<MediaMutationItem>("mutations");

    const onMediaUpdate = (updatedDoc: MediaItemType) => {
      // A bulk pass rebuilds the whole list once it finishes; doing per-document work here would
      // repeat that thousands of times over. See runBulk.
      if (bulkDepth) return;

      setEditMedia(editMedia.map((m) => (m._id === updatedDoc._id ? updatedDoc : m)));
      setData((existingData) =>
        existingData.map((m) => (m._id === updatedDoc._id ? updatedDoc : m))
      );
      lokidb.saveDatabase();
    };

    const coll = mediaColl.current;
    coll.on("update", onMediaUpdate);

    // Sync the local-download flags to what's actually on disk now that the persisted
    // DB is loaded (files may have moved containers, been deleted, or been added by hand
    // since last run).
    reconcileLocalMedia();

    // Without this the listener outlives the component: useStore() is called from eight screens
    // and every mount added another copy, so one document update ran the handler once per
    // listener ever registered.
    return () => coll.removeListener("update", onMediaUpdate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lokidb]);

  const resolveMedia = (pID: string) => {
    let mItems: MediaItemType[] = [];

    if (!mediaColl.current || !playlistsColl.current) return [];

    let pList = playlistsColl.current.findOne({
      _id: pID
    });

    if (pList)
      pList.items.forEach((_id) => {
        if (!mediaColl.current) return;
        let mItem = mediaColl.current.findOne({ _id });

        mItem && mItems.push(mItem);
      });

    return mItems;
  };

  // Whether a given item is already present in a collection's locally-cached item list. Used to
  // decide if "Show in Collection" can jump straight to the item instead of full-syncing first.
  const isMediaInPlaylist = (playlistID: string, mediaID: string) => {
    const pList = playlistsColl.current?.findOne({ _id: playlistID });
    return !!pList && pList.items.includes(mediaID);
  };

  const resetStore = () => {
    if (!mediaColl.current || !localColl.current || !usersColl.current || !playlistsColl.current)
      return;

    mediaColl.current.findAndRemove({});
    localColl.current.findAndRemove({});
    usersColl.current.findAndRemove({});

    getUsers();

    playlistsColl.current.findAndRemove({});

    playlistsColl.current.insert([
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

    getCollections();
    getPlaylists();
  };
  const addStorageMedia = (mID: string, loc: string) => {
    if (mediaColl.current) {
      const mItem = mediaColl.current.findOne({ _id: mID });

      if (loc && mItem) mediaColl.current.update({ ...mItem, localLocation: loc });
    }
  };
  const getMedia = (mediaID: string) => {
    if (!mediaColl.current) return;

    let mItem = mediaColl.current.findOne({ _id: mediaID });

    fetchGraphQL<GetMediaQueryData, GetMediaQueryVars>(getMediaQuery, {
      mediaID
    }).then((res) => {
      if (res.getMedia && mediaColl.current) {
        mItem = mItem || mediaColl.current.findOne({ _id: res.getMedia._id });

        if (mItem) mediaColl.current.update({ ...mItem, ...res.getMedia });
        else mediaColl.current.insert(res.getMedia);
      }
    });
  };
  const getCollections = () => {
    if (mediaColl.current) {
      setData(
        mediaColl.current.find({
          $or: [{ mediaType: MediaType.PLAYLIST }, { mediaType: MediaType.COLLECTION }]
        })
      );

      fetchGraphQL<GetMediaByTypeQueryData, GetMediaByTypeQueryVars>(getMediaByTypeQuery, {
        mediaType: [MediaType.PLAYLIST, MediaType.COLLECTION]
      }).then((res) => {
        if (res) {
          runBulk(() =>
            res.getMediaByType.forEach((c) => {
              if (!mediaColl.current || !playlistsColl.current) return;

              const mItem = mediaColl.current.findOne({ _id: c._id });
              if (mItem) mediaColl.current.update({ ...mItem, ...c });
              else mediaColl.current.insert(c);
              playlistsColl.current.insert({ _id: c._id, name: c.name, items: [] });
            })
          );
          setData(res.getMediaByType);
        }
      });
    }
  };
  const getPlaylists = () => {
    if (mediaColl.current) {
      const pLists = mediaColl.current.find({ mediaType: MediaType.PLAYLIST });
      setData(pLists);
      if (isOnline) setLoading(true);
      else return;
    }

    fetchGraphQL<GetMediaByTypeQueryData, GetMediaByTypeQueryVars>(getMediaByTypeQuery, {
      mediaType: [MediaType.PLAYLIST]
    })
      .then((res) => {
        if (res) {
          runBulk(() =>
            res.getMediaByType.forEach((p) => {
              if (!mediaColl.current || !playlistsColl.current) return;

              const mItem = mediaColl.current.findOne({ _id: p._id });
              if (mItem) mediaColl.current.update({ ...mItem, ...p });
              else mediaColl.current.insert(p);
              playlistsColl.current.insert({ _id: p._id, name: p.name, items: [] });
            })
          );

          setData(res.getMediaByType);
          setLoading(false);
        }
      })
      .catch(() => {
        setLoading(false);
      });
  };
  const refreshPlaylists = () => {
    if (mediaColl.current) {
      const pLists = mediaColl.current.find({ mediaType: MediaType.PLAYLIST });
      setData(pLists);
      if (isOnline) setLoading(true);
      else return;
    }

    fetchGraphQL<GetMediaByTypeQueryData, GetMediaByTypeQueryVars>(getMediaByTypeQuery, {
      mediaType: [MediaType.PLAYLIST]
    }).then((res) => {
      if (res) {
        setData(res.getMediaByType);
        setLoading(false);
      }
    });
  };
  const getPlaylistMedia = (vars: GetPlaylistMediaVars) => {
    if (!mediaColl.current || !playlistsColl.current) return;

    // The recycle bin lives in its own server collection and isn't paginated, so it
    // bypasses the normal playlist/media-collection plumbing entirely.
    if (vars.playlist.id === IDTrash) {
      if (!vars.mediaID) getDeletedMedia();
      return;
    }

    let pList = playlistsColl.current.findOne({
      _id: vars.playlist.id
    });

    // An album has no user-defined order: the server sorts it by the tracks' disk/track tags, so
    // the cached item list is only a snapshot of that sort — and one cached by a build that asked
    // for the album as a plain playlist is in the wrong order entirely. Re-fetch the whole cached
    // window on the first load of an album and rebuild the list from the response, instead of
    // short-circuiting on cache and leaving the stale order on screen. Offline the cache is all
    // there is, so keep serving it rather than starting a request that can only fail.
    const rebuildOrder = isOnline && vars.playlist.mediaType === MediaType.ALBUM && !vars.mediaID;

    // limit === 0 grabs the whole playlist/collection at once; show a dedicated sync indicator.
    if (vars.limit === 0) setSyncing(true);

    if (!vars.mediaID) {
      setData([]);
      setLoading(true);
      getMedia(vars.playlist.id);
      finishedResults.current = false;
    }

    if (pList) {
      // limit === 0 forces a full re-fetch of the whole playlist, so never short-circuit on cache.
      const changeListExists =
        pList.items.length && vars.mediaID === "" && vars.limit !== 0 && !rebuildOrder;
      setData(resolveMedia(vars.playlist.id));
      setLoading(!changeListExists);

      if (changeListExists) return;
    } else {
      // Loki's typings return the bare `E`, but insert() stamps $loki/meta on the stored doc.
      pList =
        (playlistsColl.current.insert({
          _id: vars.playlist.id,
          name: vars.playlist.name,
          items: []
        }) as (LocalPlaylist & LokiObj) | undefined) ?? null;

      setData([]);
      if (isOnline) setLoading(true);
      else {
        setSyncing(false);
        return;
      }
    }

    if ([IDQuickPlay].includes(vars.playlist.id)) {
      setData(resolveMedia(vars.playlist.id));
      setLoading(false);
      setSyncing(false);

      return;
    }

    // Re-sorting a cached album covers everything already paged in, so ask for at least that
    // many rows back — a plain page would drop the rest of the list off the screen.
    const limit =
      rebuildOrder && vars.limit !== 0
        ? Math.max(pList?.items.length ?? 0, vars.limit)
        : vars.limit;

    fetchGraphQL<GetPlaylistMediaData, GetPlaylistMediaVars>(getPlaylistMediaQuery, {
      ...vars,
      limit
    })
      .then((res) => {
        if (res && mediaColl.current && playlistsColl.current) {
          // limit === 0 fetched the whole playlist, so there is nothing left to page in.
          finishedResults.current = vars.limit === 0 || res.getPlaylistMedia.length === 0;

          runBulk(() =>
            res.getPlaylistMedia.forEach((m) => {
              if (!mediaColl.current || !playlistsColl.current) return;

              const mItem = mediaColl.current.findOne({ _id: m._id });

              if (mItem) mediaColl.current.update({ ...mItem, ...m });
              else mediaColl.current.insert(m);
              pList && !pList.items.find((itm) => itm === m._id) && pList.items.push(m._id);
            })
          );

          // A full sync (limit === 0) returns the whole playlist in server order, so rebuild the
          // item list from the response instead of only appending new ids. This reflects items
          // added, removed, or reordered on the server rather than stacking new ones at the
          // bottom and leaving deleted ones behind.
          if (pList && (vars.limit === 0 || rebuildOrder))
            pList.items = res.getPlaylistMedia.map((m) => m._id);

          pList && playlistsColl.current.update(pList);

          setData(resolveMedia(vars.playlist.id));
          setLoading(false);
        }
      })
      .catch(() => {
        setLoading(false);
      })
      .finally(() => setSyncing(false));
  };
  const refreshPlaylistMedia = (vars: GetPlaylistMediaVars) => {
    if (!mediaColl.current || !playlistsColl.current) return;

    setRefreshing(true);

    if (vars.playlist.id === IDTrash) {
      getDeletedMedia().finally(() => setRefreshing(false));
      return;
    }

    // A playlist pulled before it was ever cached (or one cached with an empty item list) still
    // has to hit the server — otherwise the refresh is a silent no-op that leaves the spinner up.
    const pList =
      playlistsColl.current.findOne({ _id: vars.playlist.id }) ||
      playlistsColl.current.insert({
        _id: vars.playlist.id,
        name: vars.playlist.name,
        items: []
      });

    if (!pList) {
      setRefreshing(false);
      return;
    }

    // Re-request at least the window already paged in, so a refresh never shrinks the list the
    // user is looking at back down to a single page — bounded by REFRESH_MAX_ROWS.
    const limit =
      vars.limit === 0 ? 0 : Math.min(Math.max(pList.items.length, vars.limit), REFRESH_MAX_ROWS);

    fetchGraphQL<GetPlaylistMediaData, GetPlaylistMediaVars>(getPlaylistMediaQuery, {
      ...vars,
      limit,
      mediaID: ""
    })
      .then((res) => {
        if (!res || !mediaColl.current || !playlistsColl.current) return;

        runBulk(() =>
          res.getPlaylistMedia.forEach((m) => {
            if (!mediaColl.current) return;

            const mItem = mediaColl.current.findOne({ _id: m._id });

            if (mItem) mediaColl.current.update({ ...mItem, ...m });
            else mediaColl.current.insert(m);
          })
        );

        // Rebuild the item list from the response instead of appending to it, so items added,
        // removed or reordered on the server are all reflected.
        const refreshedIDs = res.getPlaylistMedia.map((m) => m._id);

        // A response that exactly fills the limit means there is more past the refreshed window,
        // so carry those cached rows across rather than truncating the list to the cap. A short
        // response is the whole remainder, so anything still below it was deleted server-side and
        // is meant to disappear. Ids the refresh pulled up into the window are dropped from the
        // tail so they cannot show up twice.
        const refreshed = new Set(refreshedIDs);
        const tail =
          limit !== 0 && refreshedIDs.length === limit
            ? pList.items.slice(limit).filter((_id) => !refreshed.has(_id))
            : [];

        pList.items = [...refreshedIDs, ...tail];
        playlistsColl.current.update(pList);

        finishedResults.current = limit === 0 || res.getPlaylistMedia.length < limit;

        setData(resolveMedia(vars.playlist.id));
      })
      .catch(() => {
        // Offline / server error — keep the cached rows on screen.
      })
      // Must always clear: a rejected fetch used to leave the pull-to-refresh spinner running.
      .finally(() => setRefreshing(false));
  };
  const reorderPlaylist = (vars: ReorderPlaylistMutationVars) => {
    if (!mediaColl.current || !playlistsColl.current) return;
    const mItem = mediaColl.current.findOne({ _id: vars.mediaID });

    let pList = playlistsColl.current?.findOne({
      _id: vars.playlist.id
    });

    if (mItem && pList) {
      const mItm = data.find(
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
          playlistsColl.current.update(pList);

          setData(resolveMedia(vars.playlist.id));
          setLoading(false);
        }
      }
    }

    fetchGraphQL<ReorderPlaylistMutationData, ReorderPlaylistMutationVars>(
      reorderPlaylistMutation,
      vars
    )
      .then((res) => {
        if (res) mediaColl.current?.update({ ...mItem, ...res.reorderPlaylist });
      })
      .catch(() => {
        mutationsColl.current?.insert({
          _id: objectId(),
          query: reorderPlaylistMutation,
          vars
        });
      });
  };
  const reorderQuickPlay = (vars: ReorderQuickPlayVars) => {
    if (!mediaColl.current || !playlistsColl.current) return;

    const mItem = mediaColl.current.findOne({ _id: vars.mediaID });

    let pList: LocalPlaylist | null = playlistsColl.current?.findOne({
      _id: IDQuickPlay
    });

    if (mItem && pList) {
      const itmIdx = pList.items.findIndex((itm) => itm === vars.mediaID);

      if (vars.destinationIdx > -1 && itmIdx > -1) {
        pList.items.splice(vars.destinationIdx, 0, pList.items.splice(itmIdx, 1)[0]);
        playlistsColl.current.update(pList);

        setData(resolveMedia(IDQuickPlay));
        setLoading(false);
      }
    }
  };
  const changeRating = (vars: ChangeRatingMutationVars) => {
    const mItem = mediaColl.current?.findOne({ _id: vars.mediaID });

    if (mItem) mediaColl.current?.update({ ...mItem, rating: vars.rating });

    fetchGraphQL<ChangeRatingMutationData, ChangeRatingMutationVars>(changeRatingMutation, vars)
      .then((res) => {
        if (res) mediaColl.current?.update({ ...mItem, ...res.changeRating });
      })
      .catch(() => {
        if (mutationsColl.current) {
          mutationsColl.current.insert({
            _id: objectId(),
            query: changeRatingMutation,
            vars
          });
        }
      });
  };
  const deleteMedia = (vars: DeleteMediaMutationVars) => {
    if (!playlistsColl.current) return;
    let pLists = playlistsColl.current.find({});

    vars.mediaID.forEach((mID) => mediaColl.current?.findAndRemove({ _id: mID }));

    pLists.forEach((pList) => {
      pList.items = pList.items.filter((itm) => !vars.mediaID.includes(itm));

      playlistsColl.current?.update(pList);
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
            extra.forEach((id) => mediaColl.current?.findAndRemove({ _id: id }));
            playlistsColl.current?.find({}).forEach((pList) => {
              pList.items = pList.items.filter((itm) => !extra.includes(itm));
              playlistsColl.current?.update(pList);
            });
          }
        }

        Toast.show({ type: "success", text1: "Moved to Recently Deleted", topOffset: 160 });
      })
      .catch(() => {
        if (mutationsColl.current) {
          mutationsColl.current.insert({
            _id: objectId(),
            query: deleteMediaMutation,
            vars
          });
        }
      });
  };

  // Loads the recycle bin ("Recently Deleted"). These items live in a separate server
  // collection and are never written into the local media/playlists store.
  const getDeletedMedia = () => {
    setData([]);
    setLoading(true);
    finishedResults.current = true;

    return fetchGraphQL<GetDeletedMediaData, {}>(getDeletedMediaQuery, {})
      .then((res) => {
        if (res) setData(res.getDeletedMedia);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  };

  const restoreMedia = (mediaID: string[]) => {
    // Drop the restored rows from the trash view immediately; they reappear in the
    // library on its next load (the server re-inserts them with their original parents).
    setData((existing) => existing.filter((m) => !mediaID.includes(m._id)));

    fetchGraphQL<RestoreMediaData, RestoreMediaVars>(restoreMediaMutation, { mediaID })
      .then((res) => {
        if (res)
          Toast.show({
            type: "success",
            text1: `Restored ${res.restoreMedia.length} item${
              res.restoreMedia.length === 1 ? "" : "s"
            }`,
            topOffset: 160
          });
      })
      .catch(() => Toast.show({ type: "error", text1: "Restore failed", topOffset: 160 }));
  };

  const emptyTrash = () => {
    setData([]);

    fetchGraphQL<EmptyTrashData, {}>(emptyTrashMutation, {})
      .then((res) => {
        if (res)
          Toast.show({
            type: "success",
            text1: `Emptied Recently Deleted (${res.emptyTrash} item${
              res.emptyTrash === 1 ? "" : "s"
            })`,
            topOffset: 160
          });
      })
      .catch(() => Toast.show({ type: "error", text1: "Failed to empty trash", topOffset: 160 }));
  };
  const addBookmark = (vars: AddBookmarkMutationVars) => {
    if (!mediaColl.current) return;

    const mItem = mediaColl.current?.findOne({ _id: vars.mediaID });

    if (mItem && !vars.ytID) {
      const nBookmarks = mItem.bookmarks.slice();
      nBookmarks.push({ note: vars.note, time: vars.time });

      mediaColl.current.update({ ...mItem, bookmarks: nBookmarks });
    }

    fetchGraphQL<AddBookmarkMutationData, AddBookmarkMutationVars>(addBookmarkMutation, vars)
      .then((res) => {
        if (res) mediaColl.current?.update({ ...mItem, ...res.addBookmark });
      })
      .catch(() => {
        if (mutationsColl.current) {
          mutationsColl.current.insert({
            _id: objectId(),
            query: addBookmarkMutation,
            vars
          });
        }
      });
  };
  const removeBookmark = (vars: RemoveBookmarkMutationVars) => {
    if (!mediaColl.current) return;

    const mItem = mediaColl.current.findOne({ _id: vars.mediaID });

    if (mItem) {
      const nBookmarks = mItem.bookmarks.filter((b) => b.time !== vars.time);

      mediaColl.current.update({ ...mItem, bookmarks: nBookmarks });
    }

    fetchGraphQL<RemoveBookmarkMutationData, RemoveBookmarkMutationVars>(
      removeBookmarkMutation,
      vars
    )
      .then((res) => {
        if (res) mediaColl.current?.update({ ...mItem, ...res.removeBookmark });
      })
      .catch(() => {
        if (mutationsColl.current) {
          mutationsColl.current.insert({
            _id: objectId(),
            query: removeBookmarkMutation,
            vars
          });
        }
      });
  };
  const getUsers = () => {
    if (!usersColl.current) return;
    const uList = usersColl.current.find({});
    setUsersList(uList);
    if (isOnline) setLoading(true);
    else return;

    fetchGraphQL<GetUsersData, object>(getUsersQuery, {}).then((res) => {
      if (res) {
        usersColl.current?.findAndRemove({});

        usersColl.current?.insert(res.getUsers);
        setUsersList(res.getUsers);
        setLoading(false);
      }
    });
  };
  const addCollection = (vars: AddToCollectionMutationVars) => {
    if (!playlistsColl.current || !mediaColl.current) return;
    let pList: LocalPlaylist | null = playlistsColl.current.findOne({
      _id: vars.collectionID
    });

    vars.mediaID.forEach((mID) => {
      if (!mediaColl.current) return;

      const mItem = mediaColl.current.findOne({ _id: mID });
      const cItem = mediaColl.current.findOne({ _id: vars.collectionID });

      if (mItem && cItem) {
        // File the item under the collection locally, the same way the web store does, so
        // the info screen lists it straight away. Any existing entry for this collection is
        // dropped first, so a re-add replaces rather than stacks. `order` stays empty: the
        // server owns the fractional-index key and sends the real one back on the response.
        const filteredParents = mItem.parents.filter((p) => p.parent._id !== vars.collectionID);

        mediaColl.current.update({
          ...mItem,
          parents: [
            ...filteredParents,
            {
              parent: {
                _id: vars.collectionID,
                name: cItem.name,
                mediaType: cItem.mediaType
              } as MediaItemType,
              order: ""
            }
          ]
        });
      }
    });

    if (pList) {
      // Membership is a set: the API refuses a second parents entry for a collection, so
      // the local list has to refuse one too — otherwise re-adding an item shows it twice
      // here until the playlist is fetched again. Covers the same id arriving twice in one
      // request as well.
      const seen = new Set(pList.items);
      const nItems: string[] = [];

      vars.mediaID.forEach((mID) => {
        if (seen.has(mID)) return;

        seen.add(mID);
        nItems.push(mID);
      });

      if (nItems.length) {
        if (vars.position === CollectionPositionType.Front) pList.items.unshift(...nItems);
        else pList.items.push(...nItems);

        playlistsColl.current.update(pList);
      }
    }

    fetchGraphQL<AddToCollectionMutationData, AddToCollectionMutationVars>(
      addToCollectionMutation,
      vars
    )
      .then((res) => {
        if (res) {
          res.addToCollection.forEach((m) => {
            if (!mediaColl.current) return;

            const mItem = mediaColl.current.findOne({ _id: m._id });
            if (mItem) mediaColl.current.update({ ...mItem, ...m });
          });
        }
      })
      .catch(() => {
        if (mutationsColl.current) {
          mutationsColl.current.insert({
            _id: objectId(),
            query: addToCollectionMutation,
            vars
          });
        }
      });
  };
  const deleteCollection = (vars: DeleteCollectionMutationVars) => {
    if (!playlistsColl.current) return;
    let pList = playlistsColl.current?.findOne({
      _id: vars.collectionID
    });

    if (pList) {
      pList.items = pList.items.filter((itm) => !vars.mediaID.includes(itm));
      playlistsColl.current.update(pList);
    }

    if (vars.collectionID === IDQuickPlay) return;

    fetchGraphQL<DeleteCollectionMutationData, DeleteCollectionMutationVars>(
      deleteCollectionMutation,
      vars
    )
      .then((res) => {
        if (res)
          res.deleteCollection.forEach((m) => {
            if (!mediaColl.current) return;

            const mItem = mediaColl.current.findOne({ _id: m._id });
            if (mItem) mediaColl.current.update({ ...mItem, ...m });
          });
      })
      .catch(() => {
        if (mutationsColl.current) {
          mutationsColl.current.insert({
            _id: objectId(),
            query: deleteCollectionMutation,
            vars
          });
        }
      });
  };
  const updateMedia = (vars: UpdateMediaMutationVars) => {
    const parseVal = (val: unknown) => {
      const dateFormats = [moment.ISO_8601, "MM/DD/YYYY", "DD/MM/YYYY", "YYYY-MM-DD", "YYYY.MM.DD"];

      if (val === "") return val;
      else if (typeof val === "string") {
        if (!isNaN(Number(val)) && !isNaN(parseFloat(val))) return parseInt(val);
        else if (moment(val as MomentInput, dateFormats, true).isValid()) return new Date(val);
      }

      return val;
    };

    if (mediaColl.current) {
      vars.mediaID.forEach((mID) => {
        if (!mediaColl.current) return;

        const mItem = mediaColl.current.findOne({ _id: mID });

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

        mediaColl.current.update({
          ...mItem,
          name: nameIdx > -1 ? vars.updates[nameIdx].value : mItem.name,
          tags: tagsIdx > -1 ? vars.updates[tagsIdx].value : mItem.tags,
          description: descIdx > -1 ? vars.updates[descIdx].value : mItem.description,
          artwork: artIdx > -1 ? vars.updates[artIdx].value : mItem.artwork,
          metadata: nMeta
        });
      });

      // Sent in pieces of UPDATE_CHUNK, one after another: every changed track is moved and
      // re-tagged on the server, so a whole album in one request outlasts the timeout and its
      // queued retry fails the same way. Each piece is queued on its own if it fails.
      const chunks: string[][] = [];
      for (let i = 0; i < vars.mediaID.length; i += UPDATE_CHUNK)
        chunks.push(vars.mediaID.slice(i, i + UPDATE_CHUNK));

      (async () => {
        for (const ids of chunks) {
          const part = { ...vars, mediaID: ids };

          try {
            const res = await fetchGraphQL<UpdateMediaMutationData, UpdateMediaMutationVars>(
              updateMediaMutation,
              part
            );

            res?.updateMedia.forEach((m) => {
              if (!mediaColl.current) return;
              const mItem = mediaColl.current.findOne({ _id: m._id });

              mediaColl.current.update({ ...mItem, ...m });
            });
          } catch {
            mutationsColl.current?.insert({
              _id: objectId(),
              query: updateMediaMutation,
              vars: part
            });
          }
        }
      })();
    }
  };
  const addQuickPlay = (vars: QuickAddVars) => {
    if (!playlistsColl.current) return;
    let pList = playlistsColl.current.findOne({
      _id: IDQuickPlay
    });

    vars.mediaID.forEach((mID) => {
      if (!mediaColl.current) return;
      const mItem = mediaColl.current.findOne({ _id: mID });

      if (mItem) {
        mediaColl.current.update({
          ...mItem,
          parents: mItem.parents.filter((p) => p.parent._id !== mID)
        });
      }
    });

    if (pList) {
      pList.items.unshift(...vars.mediaID);

      playlistsColl.current.update(pList);
    }
  };
  const addPlay = (vars: AddPlayMutationVars) => {
    if (!mediaColl.current) return;
    const mItem = mediaColl.current?.findOne({ _id: vars.mediaID });

    if (mItem) {
      let playCntIdx = mItem.metadata.findIndex((m) => m.name === "playCount");
      let playDateIdx = mItem.metadata.findIndex((m) => m.name === "playDate");

      let nMeta = mItem.metadata.slice();

      if (playCntIdx > -1) nMeta[playCntIdx].value = nMeta[playCntIdx].value + 1;
      else nMeta.push({ name: "playCount", value: 1 });
      if (playDateIdx > -1) nMeta[playDateIdx].value = new Date();
      else nMeta.push({ name: "playDate", value: new Date() });

      mediaColl.current.update({
        ...mItem,
        metadata: nMeta
      });
    }

    fetchGraphQL<AddPlayMutationData, AddPlayMutationVars>(addPlayMutation, vars)
      .then((res) => {
        if (res) mediaColl.current?.update({ ...mItem, ...res.addPlay });
      })
      .catch(() => {
        if (mutationsColl.current) {
          mutationsColl.current.insert({
            _id: objectId(),
            query: addPlayMutation,
            vars
          });
        }
      });
  };
  const setPermissions = (vars: SetPermissionsMutationVars) => {
    fetchGraphQL<SetPermissionsMutationData, SetPermissionsMutationVars>(
      setPermissionsMutation,
      vars
    )
      .then((res) => {
        if (res) {
          res.setPermissions.forEach((m) => {
            if (!mediaColl.current) return;
            const mItem = mediaColl.current.findOne({ _id: m._id });
            if (mItem) mediaColl.current.update({ ...mItem, ...m });
          });
        }
      })
      .catch(() => {
        if (mutationsColl.current) {
          mutationsColl.current.insert({
            _id: objectId(),
            query: setPermissionsMutation,
            vars
          });
        }
      });
  };
  const addPlaylist = (vars: AddPlaylistMutationVars) => {
    fetchGraphQL<AddPlaylistMutationData, AddPlaylistMutationVars>(addPlaylistMutation, vars)
      .then((res) => {
        if (res) getCollections();
      })
      .catch(() => {
        if (mutationsColl.current) {
          mutationsColl.current.insert({
            _id: objectId(),
            query: addPlaylistMutation,
            vars
          });
        }
      });
  };
  const addMedia = (vars: AddMediaMutationVars) => {
    fetchGraphQL<AddMediaMutationData, AddMediaMutationVars>(addMediaMutation, vars).then(
      (_res) => {}
    );
  };
  const searchMedia = (vars: GetSearchResultsQueryVars) => {
    vars = { ...vars, adult: showAdultContent };

    if (mediaColl.current) {
      if (!vars.offset) {
        const mItems = mediaColl.current.find({ name: vars.query });

        setData(
          showAdultContent
            ? mItems
            : mItems.filter((m) => !m.metadata?.some((e) => e.name === "adult" && e.value === true))
        );
      }

      setLoading(false);
      fetchGraphQL<GetSearchResultsQueryData, GetSearchResultsQueryVars>(
        getSearchResultsQuery,
        vars
      )
        .then((res) => {
          if (res) {
            runBulk(() =>
              res.search.forEach((m) => {
                if (!mediaColl.current) return;
                const mItem = mediaColl.current.findOne({ _id: m._id });

                if (mItem) mediaColl.current.update({ ...mItem, ...m });
                else mediaColl.current.insert(m);
              })
            );

            setData([...new Map([...data, ...res.search].map((m) => [m._id, m])).values()]);
            setLoading(false);
          }
        })
        .catch(() => {
          setLoading(false);
        });
    }
  };
  const getLocalMedia = (lID: string): MediaItemType | null => {
    if (!localColl.current) return null;

    const mItem = localColl.current.find({ _id: lID });
    if (mItem.length > 0) return mItem[0];
    else return null;
  };
  const addLocalMedia = (lMedia: MediaItemType) => {
    if (!localColl.current) return null;

    const mItem = localColl.current.find({ _id: lMedia._id });

    if (mItem.length < 1) {
      localColl.current.insert(lMedia);
    }
  };
  const sendOfflineMutations = () => {
    const processMutations = async () => {
      const state = await NetInfo.fetch();

      if (!state.isConnected || !state.isInternetReachable || !mutationsColl.current) return;

      let mutations = mutationsColl.current.find({});

      for (const mutation of mutations) {
        const res = await fetchGraphQL(mutation.query, mutation.vars);

        try {
          if (res) mutationsColl.current?.remove(mutation);
        } catch (e) {
          console.log(e);
          return;
        }
      }
    };

    processMutations();
  };
  const isLocal = (mid: string) => {
    if (!mediaColl.current) return false;

    const mItem = mediaColl.current.findOne({ _id: mid });
    return !!mItem?.localLocation;
  };
  const getLocalFilename = (mid: string) => {
    if (mediaColl.current) {
      const mItem = mediaColl.current.findOne({ _id: mid });
      if (mItem && mItem.localLocation) return mItem.localLocation;
    }

    return "";
  };

  // Reconcile the downloaded files on disk against the `localLocation` flags in Loki.
  // Two directions:
  //   - A file present under `media/` whose doc isn't flagged (or is flagged with a
  //     stale path) gets its `localLocation` set — this is how a manually-added file, or
  //     a download after a container-UUID change, becomes recognized and plays locally.
  //   - A doc flagged local whose file is gone gets its flag cleared, so it stops
  //     claiming to be offline-ready and can be re-downloaded.
  const reconcileLocalMedia = () => {
    if (!mediaColl.current) return;

    const onDisk = new Set<string>();

    for (const { relPath, filename } of listLocalMediaFiles()) {
      onDisk.add(relPath);
      const id = idFromFilename(filename);
      if (!id) continue;

      const mItem = mediaColl.current.findOne({ _id: id });
      if (mItem && mItem.localLocation !== relPath) {
        mediaColl.current.update({ ...mItem, localLocation: relPath });
      }
    }

    // `$exists` is supported by LokiJS at runtime but missing from its query typings.
    for (const mItem of mediaColl.current.find({ localLocation: { $exists: true } } as any)) {
      if (!mItem.localLocation) continue;

      // Legacy absolute `file://` paths from older builds are validated directly;
      // relative paths are matched against what the directory scan actually found.
      const stillHere = mItem.localLocation.startsWith("file://")
        ? locationExists(mItem.localLocation)
        : onDisk.has(mItem.localLocation);

      if (!stillHere) mediaColl.current.update({ ...mItem, localLocation: undefined });
    }

    lokidb?.saveDatabase();
  };

  return {
    data,
    usersList,
    loading,
    refreshing,
    syncing,
    error: dataError,
    finishedResults: finishedResults.current,
    resetStore,
    addStorageMedia,
    getMedia,
    getCollections,
    getPlaylists,
    refreshPlaylists,
    getPlaylistMedia,
    refreshPlaylistMedia,
    reorderPlaylist,
    reorderQuickPlay,
    changeRating,
    deleteMedia,
    getDeletedMedia,
    restoreMedia,
    emptyTrash,
    addBookmark,
    removeBookmark,
    getUsers,
    addCollection,
    deleteCollection,
    updateMedia,
    addQuickPlay,
    addPlay,
    setPermissions,
    addPlaylist,
    addMedia,
    searchMedia,
    getLocalMedia,
    addLocalMedia,
    sendOfflineMutations,
    isLocal,
    getLocalFilename,
    reconcileLocalMedia,
    isMediaInPlaylist
  };
};
