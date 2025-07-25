import { IDAlbums, IDLibrary, IDQuickPlay, MediaItemType, Playlist } from "@/interfaces/types";
import { openDatabaseSync } from "expo-sqlite";
import { useRef, useState } from "react";
import { drizzle } from "drizzle-orm/expo-sqlite";
import { useMigrations } from "drizzle-orm/expo-sqlite/migrator";
import migrations from "@/drizzle/migrations";
import { fetchGraphQL } from "./AppProvider";
import { useDrizzleStudio } from "expo-drizzle-studio-plugin";
import * as schema from "@/db/schema";
import { artwork, bookmarks, media, mediaArtwork, mediaTags, tags } from "@/db/schema";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";

const databaseName = "player.db";
const expoDB = openDatabaseSync(databaseName);
const db = drizzle(expoDB, { schema });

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
              metadata: JSON.stringify(nItem.metadata)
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
                  id: nanoid(10),
                  ...b,
                  mediaId: mediaItem.id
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
export const useStore = () => {
  useDrizzleStudio(expoDB);
  const { success, error } = useMigrations(db, migrations);
  const [data, setData] = useState<MediaItemType[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [dataError, setDataError] = useState(null);
  const finishedResults = useRef(false);

  return {
    data,
    loading,
    refreshing,
    error: dataError,
    finishedResults: finishedResults.current,
    getPlaylistMedia: async (playlist: Playlist, limit = 10, offsetID = "", refresh = false) => {
      refresh ? setRefreshing(true) : setLoading(true);

      let playlistItem: MediaItemType | undefined = undefined;
      let fMedia: MediaItemType[] = [];

      if (!offsetID || refresh) {
        console.log("initial playlistmedia trying to get from database");
        switch (playlist.id) {
          case IDLibrary:
            try {
              fMedia = await db.query.media.findMany({
                with: {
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
                      mediaItem: {
                        columns: {
                          name: true,
                          id: true
                        }
                      }
                    }
                  }
                }
              });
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
              playlistItem = await db.query.media.findFirst({
                where: (media, { eq }) => eq(media.id, playlist.id),
                with: {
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
                      mediaItem: {
                        columns: {
                          name: true,
                          id: true
                        }
                      }
                    }
                  }
                }
              });

              if (playlistItem) {
                fMedia = await db.query.media.findMany({
                  where: (media, { eq }) => eq(schema.parents.parentId, playlist.id),
                  with: {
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
                        mediaItem: {
                          columns: {
                            name: true,
                            id: true
                          }
                        }
                      }
                    }
                  }
                });
              }
            } catch (e) {
              console.log(e);
            }
            break;
        }

        if (fMedia.length > 0) {
          console.log("Media was in database", fMedia);
          setData(fMedia);
          setLoading(false);
          return;
        }
      }

      let res = await fetchGraphQL(
        `
            query {
              getPlaylistMedia(
                playlist: {
                  id: "${playlist.id}",
                  name: "${playlist.name}",
                  mediaType: ${playlist.mediaType}
                },
                limit: ${limit},
                mediaID: "${offsetID}"
              ) {
                _id
                name
                mediaType
                tags
                parents {
                  parent {
                    _id
                    mediaType
                    name
                  }
                  ancestors
                  order
                }
                rating
                metadata {
                  name
                  value
                }
                bookmarks {
                  time
                  note
                }
                artwork
                description
                local
              }
            }
          `
      );
      refresh ? setRefreshing(false) : setLoading(false);
      fMedia = res.data.getPlaylistMedia.map((m: any) => ({ ...m, id: m._id }));

      addMediaToDB(fMedia);

      if (refresh || !offsetID) setData(fMedia);
      else setData((existingData) => [...existingData, ...fMedia]);
    },
    getMediaByType: async (mediaType: number[], limit = 0, offset = 0) => {
      setLoading(true);
      let res = await fetchGraphQL(
        `
            query {
                getMediaByType(mediaType: ${mediaType}, limit: ${limit}, offset: ${offset}) {
                _id
                name
                mediaType
                smart
                tags
                parents {
                    parent {
                    _id
                    mediaType
                    name
                    }
                    ancestors
                    order
                }
                rating
                metadata {
                    name
                    value
                }
                bookmarks {
                    time
                    note
                }
                artwork
                description
                local
                }
            }
        `
      );

      const fMedia = res.data.getMediaByType.map((m: any) => ({ ...m, id: m._id }));

      addMediaToDB(fMedia);

      setLoading(false);
      setData(fMedia);
    },

    addPlay: async (mediaID = "") => {
      await fetchGraphQL(
        `
          mutation {
            addPlay(mediaID: "${mediaID}") {
              _id
              parents {
                parent {
                  _id
                  mediaType
                  name
                }
                order
              }
              metadata {
                name
                value
              }
            }
          }
        `
      );
    },
    searchMedia: async (limit: number, offset: number, query: string, youtube: boolean = false) => {
      if (!query) {
        setData([]);
        return;
      }

      setLoading(true);
      let res = await fetchGraphQL(
        `
          query search {
            search(limit: ${limit}, offset: ${offset}, query: "${query}", youtube: ${youtube} ) {
                _id
                name
                mediaType
                tags
                parents {
                  parent {
                    _id
                    mediaType
                    name
                  }
                  ancestors
                  order
                }
                rating
                metadata {
                  name
                  value
                }
                bookmarks {
                  time
                  note
                }
                artwork
                description
            }
          }
        `
      );

      const fmedia = res.data.search;

      setLoading(false);
      if (!fmedia.length) finishedResults.current = true;
      if (offset === 0) setData(fmedia);
      else setData((existingData) => [...existingData, ...fmedia]);
    }
  };
};
