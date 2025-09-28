import { openDatabaseSync, addDatabaseChangeListener } from "expo-sqlite";
import { useEffect, useRef, useState } from "react";
import { drizzle } from "drizzle-orm/expo-sqlite";
import { useMigrations } from "drizzle-orm/expo-sqlite/migrator";
import migrations from "@/drizzle/migrations";
import { useDrizzleStudio } from "expo-drizzle-studio-plugin";
import * as schema from "@/db/schema";
import { artwork, bookmarks, media, mediaArtwork, mediaTags, parents, tags } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { useFetchGraphQL } from "@/hooks/useFetchGraphQL";
import { objectId } from "@/utils";
import { type EventSubscription } from "expo-modules-core";

import {
  addPlayMutation,
  addToCollectionMutation,
  changeRatingMutation,
  deleteCollectionMutation,
  getMediaByTypeQuery,
  getPlaylistMediaQuery,
  getSearchResultsQuery
} from "@/gql";

import {
  IDAlbums,
  IDLibrary,
  IDQuickPlay,
  MediaItemType,
  DBMediaItemType,
  Playlist,
  GetPlaylistMediaData,
  GetPlaylistMediaVars,
  GetMediaByTypeQueryData,
  GetMediaByTypeQueryVars,
  AddPlayMutationData,
  AddPlayMutationVars,
  GetSearchResultsQueryData,
  GetSearchResultsQueryVars,
  AddToCollectionMutationData,
  AddToCollectionMutationVars,
  DeleteCollectionMutationVars,
  DeleteCollectionMutationData
} from "@/interfaces/types";

const databaseName = "player.db";
const expoDB = openDatabaseSync(databaseName, { enableChangeListener: true });
const db = drizzle(expoDB, { schema });

const mediaQueryOptions = {
  bookmarks: {
    columns: {
      note: true,
      time: true
    }
  },
  tags: {
    columns: {},
    with: {
      tag: {
        columns: {
          tag: true
        }
      }
    }
  },
  artwork: {
    columns: {},
    with: {
      artwork: {
        columns: {
          artwork: true
        }
      }
    }
  },
  parents: {
    columns: {
      parentId: true,
      order: true
    },
    with: {
      parent: {
        columns: {
          name: true,
          id: true
        }
      }
    }
  }
};

const addMediaToDB = async (newMedia: MediaItemType[]) => {
  await db.transaction(async (tx) => {
    for (const mediaItem of newMedia) {
      const nItem = {
        id: mediaItem.id,
        name: mediaItem.name,
        mediaType: mediaItem.mediaType,
        rating: mediaItem.rating,
        description: mediaItem.description,
        metadata: JSON.stringify(mediaItem.metadata)
      };

      try {
        const existingItem = await db.query.media.findFirst({
          where: (media, { eq }) => eq(media.id, mediaItem.id)
        });

        if (existingItem) {
          await tx
            .update(media)
            .set({
              name: nItem.name,
              mediaType: nItem.mediaType,
              rating: nItem.rating,
              description: nItem.description,
              metadata: nItem.metadata
            })
            .where(eq(media.id, nItem.id));
        } else {
          try {
            await tx.insert(media).values(nItem);
            for (const art of mediaItem.artwork) {
              const existingArt = await db.query.artwork.findFirst({
                where: (a, { eq }) => eq(a.artwork, art)
              });
              if (!existingArt) {
                await tx.insert(artwork).values({ artwork: art });
                await tx.insert(mediaArtwork).values({ mediaId: mediaItem.id, artworkId: art });
              } else {
                await tx.insert(mediaArtwork).values({ mediaId: mediaItem.id, artworkId: art });
              }
            }
            for (const tag of mediaItem.tags) {
              const existingTag = await db.query.tags.findFirst({
                where: (t, { eq }) => eq(t.tag, tag)
              });
              if (!existingTag) {
                await tx.insert(tags).values({ tag });
                await tx.insert(mediaTags).values({ mediaId: mediaItem.id, tagId: tag });
              } else {
                await tx.insert(mediaTags).values({ mediaId: mediaItem.id, tagId: tag });
              }
            }
            if (mediaItem.bookmarks.length)
              await tx.insert(bookmarks).values(
                mediaItem.bookmarks.map((b) => ({
                  id: objectId(),
                  ...b,
                  mediaId: mediaItem.id
                }))
              );
            if (mediaItem.parents.length)
              await tx.insert(parents).values(
                mediaItem.parents.map((p) => ({
                  parentId: p.parent._id,
                  mediaId: mediaItem.id,
                  order: p.order
                }))
              );
          } catch (e) {
            console.log(e);
          }
        }
      } catch (e) {
        console.log(e);
      }
    }
  });
};

const reshapeMedia = (dbMedia: DBMediaItemType[]): MediaItemType[] => {
  return dbMedia.map((mediaItem) => ({
    id: mediaItem.id,
    smart: mediaItem.smart,
    metadata: JSON.parse(mediaItem.metadata as string),
    rating: mediaItem.rating,
    name: mediaItem.name,
    tags: mediaItem.tags.map((mt) => mt.tag.tag),
    parents: mediaItem.parents.map((p) => ({
      parent: {
        id: p.parent.id,
        mediaType: p.parent.mediaType,
        name: p.parent.name
      },
      order: p.order ?? ""
    })),
    mediaType: mediaItem.mediaType,
    bookmarks: mediaItem.bookmarks.map((b) => ({
      note: b.note,
      time: b.time
    })),
    artwork: mediaItem.artwork.map((ma) => ma.artwork.artwork),
    description: mediaItem.description,
    localLocation: mediaItem.localLocation
  }));
};

const updateMedia = (mItem: MediaItemType, uItem: MediaItemType) => {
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

export const useStore = () => {
  useDrizzleStudio(expoDB);
  const changeListener = useRef<EventSubscription | null>(null);
  const { success, error } = useMigrations(db, migrations);
  const [data, setData] = useState<MediaItemType[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dataError, setDataError] = useState("");
  const finishedResults = useRef(false);
  const { fetchGraphQL } = useFetchGraphQL();

  useEffect(() => {
    changeListener.current = addDatabaseChangeListener(({ rowId, tableName }) => {
      if (tableName === "media") {
        db.select()
          .from(media)
          .where(eq(sql`_rowid_`, rowId))
          .then((res) => {
            if (res.length && res[0].localLocation) {
              db.query.media
                .findFirst({
                  where: (media, { eq }) => eq(media.id, res[0].id),
                  with: mediaQueryOptions
                })
                .then((dbRes) => {
                  if (dbRes) {
                    const fMedia = reshapeMedia([dbRes])[0];
                    setData((existingData) =>
                      existingData.map((m) => (m.id === res[0].id ? fMedia : m))
                    );
                  }
                });
            }
          });
      }
    });

    return () => {
      changeListener.current?.remove();
    };
  }, []);

  return {
    data,
    loading,
    refreshing,
    error: dataError,
    finishedResults: finishedResults.current,
    getPlaylistMedia: async (playlist: Playlist, limit = 10, offsetID = "", refresh = false) => {
      refresh ? setRefreshing(true) : setLoading(true);

      let fMedia: MediaItemType[] = [];

      if (!offsetID || refresh) {
        switch (playlist.id) {
          case IDLibrary:
            try {
              const dbRes = await db.query.media.findMany({
                with: mediaQueryOptions
              });

              fMedia = reshapeMedia(dbRes);
            } catch (e) {
              console.log(e);
            }

            break;
          case IDAlbums:
            break;
          case IDQuickPlay:
            break;
          default:
            try {
              const playlistItem = await db.query.media.findFirst({
                where: (media, { eq }) => eq(media.id, playlist.id),
                with: mediaQueryOptions
              });

              if (playlistItem) {
                const dbRes = await db.query.parents.findMany({
                  where: (parent, { eq }) => eq(parent.parentId, playlist.id),
                  with: {
                    mediaItem: {
                      with: mediaQueryOptions
                    }
                  }
                });

                fMedia = reshapeMedia(dbRes.map((p) => p.mediaItem));
              }
            } catch (e) {
              console.log(e);
            }
            break;
        }

        if (fMedia.length > 0) {
          setData(fMedia);
          setLoading(false);
          return;
        }
      }

      let res = await fetchGraphQL<GetPlaylistMediaData, GetPlaylistMediaVars>(
        getPlaylistMediaQuery,
        {
          playlist: {
            id: playlist.id,
            name: playlist.name,
            mediaType: playlist.mediaType
          },
          limit: limit,
          mediaID: offsetID
        }
      );

      refresh ? setRefreshing(false) : setLoading(false);

      if (!res) {
        setDataError("Error fetching playlist media");
        return;
      }
      fMedia = res.getPlaylistMedia.map((m: any) => ({ ...m, id: m._id }));

      addMediaToDB(fMedia);

      if (refresh || !offsetID) setData(fMedia);
      else setData((existingData) => [...existingData, ...fMedia]);
    },
    getMediaByType: async (mediaType: number[], limit = 0, offset = 0, refresh = false) => {
      let fMedia: MediaItemType[] = [];

      setLoading(true);

      if (!refresh) {
        const dbRes = await db.query.media.findMany({
          where: (media, { inArray }) => inArray(media.mediaType, mediaType),
          with: mediaQueryOptions
        });
        fMedia = reshapeMedia(dbRes);

        if (fMedia.length > 0) {
          setData(fMedia);
          setLoading(false);
          return;
        }
      }

      let res = await fetchGraphQL<GetMediaByTypeQueryData, GetMediaByTypeQueryVars>(
        getMediaByTypeQuery,
        { mediaType: [mediaType], limit, offset }
      );

      if (!res) {
        setDataError("Error fetching media");
        return;
      }

      fMedia = res.getMediaByType.map((m: any) => ({ ...m, id: m._id }));

      addMediaToDB(fMedia);

      setLoading(false);
      setData(fMedia);
    },
    addPlay: async (mediaID = "") => {
      await fetchGraphQL<AddPlayMutationData, AddPlayMutationVars>(addPlayMutation, { mediaID });
    },
    addCollection: async (vars: AddToCollectionMutationVars) => {
      for (const mID of vars.mediaID) {
        const mItem = await db.query.media.findFirst({
          where: (media, { eq }) => eq(media.id, mID)
        });

        if (mItem) {
          updateMedia(mItem, {
            ...mItem,
            parents: mItem.parents.filter((p) => p.parent._id !== mID)
          });
        }
      }

      fetchGraphQL<AddToCollectionMutationData, AddToCollectionMutationVars>(
        addToCollectionMutation,
        vars
      )
        .then((res) => {
          if (res) {
            res.addToCollection.forEach((m) => {
              const mItem: MediaItemType = mediaColl?.findOne({ _id: m._id });
              if (mItem) updateMedia(mItem, m);
            });
          }
        })
        .catch(() => {
          /*
          if (mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: addToCollectionMutation,
              vars
            });
            lokidb.saveDatabase();
          }*/
        });
    },
    deleteCollection: (vars: DeleteCollectionMutationVars) => {
      if (vars.collectionID === IDQuickPlay) return;

      fetchGraphQL<DeleteCollectionMutationData, DeleteCollectionMutationVars>(
        deleteCollectionMutation,
        vars
      )
        .then((res) => {
          if (res)
            res.deleteCollection.forEach((m) => {
              const mItem: MediaItemType = mediaColl.findOne({ _id: m._id });
              if (mItem) updateMedia(mItem, m);
            });
        })
        .catch(() => {
          /*
          if (mutationsColl) {
            mutationsColl.insert({
              _id: nanoid(10),
              query: deleteCollectionMutation,
              vars
            });
            lokidb.saveDatabase();
          }*/
        });
    },
    searchMedia: async (limit: number, offset: number, query: string, youtube: boolean = false) => {
      if (!query) {
        setData([]);
        return;
      }

      setLoading(true);

      let res = await fetchGraphQL<GetSearchResultsQueryData, GetSearchResultsQueryVars>(
        getSearchResultsQuery,
        { limit, offset, query, youtube }
      );

      if (!res) {
        setDataError("Error searching media");
        return;
      }

      const fmedia = res.search.map((m: any) => ({ ...m, id: m._id }));

      setLoading(false);
      if (!fmedia.length) finishedResults.current = true;
      if (offset === 0) setData(fmedia);
      else setData((existingData) => [...existingData, ...fmedia]);
    },
    changeRating: async (mediaID: string, newRating: number) => {
      await fetchGraphQL(changeRatingMutation, {
        mediaID,
        rating: newRating
      });
    },
    addStorageMedia: async (mediaID: string, localLocation: string) => {
      const mItem = data.find((m) => m.id === mediaID);

      if (mItem) {
        setData((existingData) =>
          existingData.map((m) => (m.id === mediaID ? { ...m, localLocation } : m))
        );
      }

      await db
        .update(media)
        .set({
          localLocation
        })
        .where(eq(media.id, mediaID));
    }
  };
};
