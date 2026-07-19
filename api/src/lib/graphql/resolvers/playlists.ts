import mongoose from "mongoose";
import { Media, MediaModel, SmartQuery } from "$lib/server/models/Media";
import { authCheck } from "$lib/server/util/check-auth";
import type { Context, User } from "$lib/server/models/User";
import { GraphQLError } from "graphql";

import {
  Resolver,
  Query,
  Mutation,
  Arg,
  Int,
  Field,
  ID,
  InputType,
  Authorized,
  Ctx
} from "type-graphql";

import {
  addLocation,
  MediaType,
  generateOrder,
  generateOrderKeys,
  isValidOrderKey,
  ORDER_KEY_MAX_LEN,
  flattenMetadataQuery,
  CollectionPositionType
} from "$lib/server/util/media";

@InputType()
class PlaylistInput {
  @Field(() => ID)
  id!: mongoose.Types.ObjectId;

  @Field(() => String)
  name!: string;

  @Field(() => Int)
  mediaType!: number;
}

const processSmartQuery = async (
  playlist: PlaylistInput,
  smartQuery: SmartQuery[],
  mediaID: mongoose.Types.ObjectId | string,
  user: User
) => {
  const finalQuery: Record<string, unknown>[] = [];
  const finalMatch: Record<string, unknown>[] = [];
  const finalSort: Record<string, unknown>[] = [];
  const finalLimit: Record<string, unknown>[] = [];

  const sortFound = smartQuery.findIndex((q) => q.operation === "sort") > -1;
  if (!sortFound) {
    smartQuery.push({
      operation: "sort",
      field: "id",
      criteria: {
        op: "none",
        value: -1
      }
    });
  }

  for (let sIdx = 0; sIdx < smartQuery.length; sIdx++) {
    const sQuery = smartQuery[sIdx];

    switch (sQuery.operation) {
      case "sort":
        finalSort.push({
          $sort: {
            [sQuery.field]: sQuery.criteria.value
          }
        });

        if (mediaID) {
          const sField = sQuery.criteria.value === -1 ? "$lt" : "$gt";
          if (sQuery.field === "id")
            finalMatch.push({
              $match: {
                _id: { [sField]: mediaID, acl: authCheck(user) }
              }
            });
          else {
            const lMedia = await MediaModel.aggregate([
              {
                $match: { _id: mediaID }
              },
              ...flattenMetadataQuery,
              {
                $addFields: {
                  order: {
                    $filter: {
                      input: "$$ROOT.parents",
                      as: "p",
                      cond: {
                        $eq: ["$$p.parent", new mongoose.Types.ObjectId(playlist.id)]
                      }
                    }
                  }
                }
              }
            ]).allowDiskUse(true);

            finalMatch.push({
              $match: {
                [sQuery.field]: { [sField]: lMedia[0][sQuery.field] },
                acl: authCheck(user)
              }
            });
          }
        } else {
          finalMatch.push({
            $match: { acl: authCheck(user) }
          });
        }
        break;
      case "limit":
        finalLimit.push({
          $limit: sQuery.criteria.value
        });

        finalMatch.push({
          $match: { acl: authCheck(user) }
        });
        break;
      case "match": {
        const opVal = sQuery.criteria.op
          ? { [`$${sQuery.criteria.op}`]: sQuery.criteria.value }
          : sQuery.criteria.value;
        finalQuery.push({
          $match: {
            [sQuery.field]: opVal,
            acl: authCheck(user)
          }
        });

        break;
      }
    }
  }

  return [finalQuery, finalSort, finalMatch, finalLimit];
};

// Members of a (non-smart) collection, each with an `order` field holding that collection's
// parent entry, sorted by its fractional-index key.
const collectionMembers = (collectionID: mongoose.Types.ObjectId) =>
  MediaModel.aggregate([
    // Match on parents.parent first (index-backed) — this only needs the fractional-index
    // order key, never flattened metadata, so flattenMetadataQuery is omitted.
    { $match: { "parents.parent": collectionID } },
    {
      $addFields: {
        order: {
          $filter: {
            input: "$$ROOT.parents",
            as: "p",
            cond: { $eq: ["$$p.parent", collectionID] }
          }
        }
      }
    },
    { $sort: { "order.order": 1 } }
  ]).allowDiskUse(true);

// Reassign every member of a collection an evenly spaced fresh key. Used to migrate legacy
// keys and as the safety valve when a key grows past ORDER_KEY_MAX_LEN. One bulk write,
// triggered rarely — not on every reorder. Returns the recompacted, re-sorted members.
const rebalanceCollection = async (collectionID: mongoose.Types.ObjectId) => {
  const members = await collectionMembers(collectionID);

  if (members.length) {
    const keys = generateOrderKeys(members.length);
    await MediaModel.bulkWrite(
      members.map((m, i) => ({
        updateOne: {
          filter: { _id: m._id, "parents.parent": collectionID },
          update: { $set: { "parents.$.order": keys[i] } }
        }
      }))
    );
  }

  return collectionMembers(collectionID);
};

@Resolver()
export class PlaylistsResolvers {
  @Authorized()
  @Query(() => [Media])
  async getMediaByType(
    @Ctx() context: Context,
    @Arg("mediaType", () => [Int!]) mediaType: number[],
    @Arg("limit", () => Int, { nullable: true }) limit?: number,
    @Arg("offset", () => Int, { nullable: true }) offset?: number
  ) {
    if (!context.locals.user && !context.locals.session)
      throw new GraphQLError("Unauthorized, not logged in");

    try {
      limit = limit ? limit : 0;
      offset = offset ? offset : 0;
      let media = await MediaModel.find({
        $or: mediaType.map((mt) => ({
          mediaType: mt
        })),
        acl: authCheck(context.locals.user)
      })
        .sort({ name: 1 })
        .limit(limit)
        .skip(offset);

      media = await MediaModel.populate(media, {
        path: "parents.parent",
        model: "Media"
      });

      return media;
    } catch (err) {
      throw new Error(String(err));
    }
  }

  @Authorized()
  @Query(() => [Media])
  async getPlaylistMedia(
    @Ctx() context: Context,
    @Arg("playlist", () => PlaylistInput) playlist: PlaylistInput,
    @Arg("limit", () => Int) limit: number,
    @Arg("mediaID", () => ID) mediaID: string | mongoose.Types.ObjectId
  ) {
    if (!context.locals.user && !context.locals.session)
      throw new GraphQLError("Unauthorized, not logged in");

    if (mediaID) mediaID = new mongoose.Types.ObjectId(mediaID);
    try {
      limit = limit ? limit : 0;
      let finalQuery: any[] = [];
      let finalSort: any[] = [];
      let finalMatch: any[] = [];
      let finalLimit: any[] = [];
      let lMedia: Media[] = [];
      // flattenMetadataQuery ($addFields + $replaceRoot over the WHOLE collection) is
      // only needed by smart playlists, whose smartQuery can match/sort on flattened
      // metadata fields. Plain playlists/collections/albums/Library/Albums filter on
      // parents.parent (index-backed) or top-level fields, so flattening is pure
      // overhead there — and running it first forces a full collection scan. Default
      // to skipping it; the smart branch opts back in.
      let needsFlatten = false;

      if (mediaID) {
        // The cursor doc's order value: parents-filter for plain playlists,
        // diskNumber/mediaNumber for albums. Neither reads flattened metadata, and
        // lMedia is unused on the smart path (processSmartQuery reads its own cursor),
        // so no flattenMetadataQuery is needed here.
        lMedia = await MediaModel.aggregate([
          {
            $match: { _id: mediaID, acl: authCheck(context.locals.user) }
          },
          playlist.mediaType === MediaType.ALBUM
            ? {
                $addFields: {
                  order: {
                    $add: [
                      {
                        $multiply: [
                          { $convert: { input: "$diskNumber", to: "int", onError: 1, onNull: 1 } },
                          1000
                        ]
                      },
                      { $convert: { input: "$mediaNumber", to: "int", onError: 0, onNull: 0 } }
                    ]
                  }
                }
              }
            : {
                $addFields: {
                  order: {
                    $filter: {
                      input: "$$ROOT.parents",
                      as: "p",
                      cond: {
                        $eq: ["$$p.parent", new mongoose.Types.ObjectId(playlist.id)]
                      }
                    }
                  }
                }
              }
        ]).allowDiskUse(true);
      }

      if (playlist.name === "Library") {
        if (mediaID)
          finalMatch.push({
            $match: { _id: { $gt: mediaID }, acl: authCheck(context.locals.user) }
          });
        else {
          finalMatch.push({
            $match: { acl: authCheck(context.locals.user) }
          });
        }
      } else if (playlist.name === "Albums") {
        if (mediaID)
          finalMatch.push({
            $match: {
              $and: [
                { _id: { $gt: mediaID } },
                { mediaType: MediaType.ALBUM },
                { acl: authCheck(context.locals.user) }
              ]
            }
          });
        else
          finalQuery.push({
            $match: {
              mediaType: MediaType.ALBUM,
              acl: authCheck(context.locals.user)
            }
          });
      } else if ([MediaType.PLAYLIST, MediaType.COLLECTION].includes(playlist.mediaType)) {
        const plistType = await MediaModel.findById(playlist.id);

        if (plistType?.smart) {
          needsFlatten = true;
          [finalQuery, finalSort, finalMatch, finalLimit] = await processSmartQuery(
            playlist,
            plistType.smartQuery!,
            mediaID,
            context.locals.user
          );
        } else {
          finalQuery.push({
            $match: {
              "parents.parent": new mongoose.Types.ObjectId(playlist.id),
              acl: authCheck(context.locals.user)
            }
          });

          finalQuery.push({
            $addFields: {
              order: {
                $filter: {
                  input: "$$ROOT.parents",
                  as: "p",
                  cond: {
                    $eq: ["$$p.parent", new mongoose.Types.ObjectId(playlist.id)]
                  }
                }
              }
            }
          });

          finalSort.push({
            $sort: {
              "order.order": 1
            }
          });

          if (mediaID) {
            finalMatch.push({
              $match: {
                "order.order": { $gt: (lMedia[0] as any).order[0].order }
              }
            });
          }
        }
      } else if (playlist.mediaType === MediaType.ALBUM) {
        finalQuery.push({
          $match: {
            "parents.parent": new mongoose.Types.ObjectId(playlist.id),
            acl: authCheck(context.locals.user)
          }
        });

        finalQuery.push({
          $addFields: {
            order: {
              $add: [
                {
                  $multiply: [
                    { $convert: { input: "$diskNumber", to: "int", onError: 1, onNull: 1 } },
                    1000
                  ]
                },
                { $convert: { input: "$mediaNumber", to: "int", onError: 0, onNull: 0 } }
              ]
            }
          }
        });

        finalSort.push({
          $sort: {
            order: 1
          }
        });

        if (mediaID) {
          finalMatch.push({
            $match: {
              order: { $gt: (lMedia[0] as any).order }
            }
          });
        }
      }

      const plist = await MediaModel.aggregate([
        ...(needsFlatten ? flattenMetadataQuery : []),
        ...finalQuery,
        ...finalSort,
        ...finalMatch,
        ...finalLimit,
        // limit <= 0 means "fetch the whole collection/playlist" (MongoDB $limit must be positive).
        ...(limit > 0 ? [{ $limit: limit }] : [])
      ]).allowDiskUse(true);

      const media = await MediaModel.populate(plist, {
        path: "parents.parent",
        model: "Media"
      });

      return addLocation(media);
    } catch (err) {
      throw new Error(String(err));
    }
  }

  @Authorized()
  @Mutation(() => Media)
  async addPlaylist(@Arg("name", () => String) name: string, @Arg("type", () => Int) type: number) {
    const insertRes = await MediaModel.collection.insertOne({
      dateModified: new Date(),
      dateAdded: new Date(),
      mediaType: type,
      rating: 0,
      name,
      metadata: [],
      tags: [],
      parents: [],
      bookmarks: [],
      acl: [],
      artwork: [],
      description: ""
    });

    const nMedia = await MediaModel.findById(insertRes.insertedId);
    if (nMedia) return nMedia;
    else throw new Error("Error adding playlist.");
  }

  @Authorized()
  @Mutation(() => Media)
  async reorderPlaylist(
    @Arg("playlist", () => PlaylistInput) playlist: PlaylistInput,
    @Arg("mediaID", () => ID) mediaID: mongoose.Types.ObjectId | string,
    @Arg("destinationOrder", () => String) destinationOrder: string,
    @Arg("after", () => Boolean) after: boolean
  ) {
    mediaID = new mongoose.Types.ObjectId(mediaID);
    const collectionID = new mongoose.Types.ObjectId(playlist.id);
    const plistType = await MediaModel.findById(collectionID);

    if (plistType?.smart) {
      return [];
    }

    let plist = await collectionMembers(collectionID);

    // Recompact the collection and re-anchor `destinationOrder` (a key, now stale) to the
    // drop target's position in the freshly keyed list.
    const reindex = async () => {
      const targetIdx = plist.findIndex((media) => media.order[0].order === destinationOrder);
      plist = await rebalanceCollection(collectionID);
      destinationOrder = targetIdx > -1 ? plist[targetIdx].order[0].order : "";
    };

    const orderForDestination = () => {
      const nIdx = plist.findIndex((media) => media.order[0].order === destinationOrder);
      const prevOrder = after ? destinationOrder : nIdx > 0 ? plist[nIdx - 1].order[0].order : "";
      const nextOrder = after
        ? nIdx > -1 && nIdx + 1 < plist.length
          ? plist[nIdx + 1].order[0].order
          : ""
        : destinationOrder;

      return generateOrder(prevOrder, nextOrder);
    };

    // Migrate legacy keys before they reach generateOrder (which would otherwise throw).
    if (plist.some((media) => !isValidOrderKey(media.order[0].order))) await reindex();

    let nOrder = orderForDestination();

    // Safety valve: the key grew too long (many inserts into the same gap) — recompact and retry.
    if (nOrder.length > ORDER_KEY_MAX_LEN) {
      await reindex();
      nOrder = orderForDestination();
    }

    const uMedia = await MediaModel.findOneAndUpdate(
      {
        _id: mediaID,
        "parents.parent": collectionID
      },
      { $set: { "parents.$.order": nOrder } },
      { new: true, populate: { path: "parents.parent", model: "Media" } }
    );

    if (uMedia) return uMedia;

    throw new Error("Update failed");
  }

  @Authorized()
  @Mutation(() => [Media])
  async addToCollection(
    @Arg("mediaID", () => [ID], { nullable: "items" }) mediaID: string[],
    @Arg("collectionID", () => ID)
    collectionID: string | mongoose.Types.ObjectId,
    @Arg("position", () => Int) position: number
  ) {
    let nMedia: Media[] = [];
    let nOrder = "";
    let lastOrder = "";
    let firstOrder = "";

    collectionID = new mongoose.Types.ObjectId(collectionID);

    const plistType = await MediaModel.findById(collectionID);

    if (plistType?.smart) {
      return [];
    }

    let plist = await collectionMembers(collectionID);

    // Migrate legacy keys before they reach generateOrder (which would otherwise throw).
    if (plist.some((media) => !isValidOrderKey(media.order[0].order)))
      plist = await rebalanceCollection(collectionID);

    if (plist.length) {
      firstOrder = plist[0].order[0].order;
      lastOrder = plist.slice(-1)[0].order[0].order;
    }

    switch (position) {
      case CollectionPositionType.FRONT:
        nOrder = generateOrder("", firstOrder);
        break;
      case CollectionPositionType.BACK:
        nOrder = generateOrder(lastOrder, "");
        break;
    }

    let parents = plistType!.parents.slice();

    while (parents.length) {
      const p = parents.pop();
      const pMedia = await MediaModel.findById(p?.parent);

      if (pMedia) {
        parents.push(...pMedia.parents);
      }
    }

    for (let i = 0; i < mediaID.length; i++) {
      if (collectionID.toString() === mediaID[i]) continue;

      const uMedia = await MediaModel.findByIdAndUpdate(
        mediaID[i],
        {
          $push: {
            parents: { parent: collectionID, order: nOrder }
          }
        },
        { new: true, populate: { path: "parents.parent", model: "Media" } }
      );

      switch (position) {
        case CollectionPositionType.FRONT:
          nOrder = generateOrder("", nOrder);
          break;
        case CollectionPositionType.BACK:
          nOrder = generateOrder(nOrder, "");
          break;
      }

      if (uMedia) nMedia.push(uMedia);
    }

    return addLocation(nMedia);
  }

  @Authorized()
  @Mutation(() => [Media])
  async deleteCollection(
    @Arg("mediaID", () => [ID], { nullable: "items" })
    mediaID: mongoose.Types.ObjectId[],
    @Arg("collectionID", () => ID)
    collectionID: string | mongoose.Types.ObjectId
  ) {
    let nMedia: Media[] = [];
    collectionID = new mongoose.Types.ObjectId(collectionID);

    for (let i = 0; i < mediaID.length; i++) {
      const uMedia = await MediaModel.findByIdAndUpdate(
        mediaID[i],
        { $pull: { parents: { parent: collectionID } } },
        { new: true, populate: { path: "parents.parent", model: "Media" } }
      );

      if (uMedia) nMedia.push(uMedia);
    }

    return addLocation(nMedia);
  }
}
