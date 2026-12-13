import mongoose from "mongoose";
import { Media, MediaModel, SmartQuery } from "$lib/server/models/Media";
import { authCheck } from "$lib/server/util/check-auth";
import type { Context, User } from "$lib/server/models/User";
import { GraphQLError } from "graphql";
import Anything from "$lib/graphql/anytype";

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
  generateOrders,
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

// Input mirror of the SmartCriteria/SmartQuery ObjectTypes on the Media model so the
// clients can send smart-playlist rules on create/edit. `value` is the Anything scalar
// (string, number, or an array for the "range" operator).
@InputType()
class SmartCriteriaInput {
  @Field(() => String)
  op!: string;

  @Field(() => Anything, { nullable: true })
  value: any;
}

@InputType()
class SmartQueryInput {
  @Field(() => String)
  operation!: string;

  @Field(() => String)
  field!: string;

  @Field(() => SmartCriteriaInput)
  criteria!: SmartCriteriaInput;
}

// Values arrive from text inputs as strings; comparison/range operators need real numbers
// so Mongo compares numerically against numeric fields.
const coerceValue = (op: string, value: unknown): unknown => {
  const toNum = (v: unknown) =>
    typeof v === "string" && v.trim() !== "" && !isNaN(Number(v)) ? Number(v) : v;

  if (op === "range" && Array.isArray(value)) return value.map(toNum);
  if (["gt", "lt", "gte", "lte"].includes(op)) return toNum(value);
  return value;
};

// Bytes/seconds multipliers for unit-based limits ("keep the first 90 minutes / 500 MB").
const LIMIT_UNIT_FIELD: Record<string, string> = {
  minutes: "totalTime",
  hours: "totalTime",
  MB: "size",
  GB: "size"
};
const LIMIT_UNIT_MULTIPLIER: Record<string, number> = {
  minutes: 60,
  hours: 3600,
  MB: 1e6,
  GB: 1e9
};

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
  let isRandom = false;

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

  // Sample size for a "selected by random" playlist — bounded by an items-limit rule when
  // present, otherwise a sensible default.
  const itemsLimit = smartQuery.find(
    (q) => q.operation === "limit" && (!q.criteria.op || q.criteria.op === "items")
  );
  const sampleSize =
    Number(itemsLimit?.criteria.value) > 0 ? Number(itemsLimit!.criteria.value) : 500;

  for (let sIdx = 0; sIdx < smartQuery.length; sIdx++) {
    const sQuery = smartQuery[sIdx];

    switch (sQuery.operation) {
      case "sort": {
        // "selected by random": $sample gives a random subset. A fresh $sample on every
        // paging request would re-draw an overlapping set and never advance, so a random
        // playlist loads as a SINGLE batch: the whole random selection comes back on the
        // first fetch (mediaID === "", outer page-limit skipped by getPlaylistMedia), and a
        // paging request (cursor present) returns nothing to signal the end.
        if (sQuery.criteria.op === "random") {
          isRandom = true;
          if (mediaID) {
            finalMatch.push({ $match: { _id: { $exists: false } } });
          } else {
            finalSort.push({ $sample: { size: sampleSize } });
            finalMatch.push({ $match: { acl: authCheck(user) } });
          }
          break;
        }

        const sortField = sQuery.field;
        finalSort.push({
          $sort: {
            [sortField]: sQuery.criteria.value
          }
        });

        if (mediaID) {
          const sField = sQuery.criteria.value === -1 ? "$lt" : "$gt";
          if (sQuery.field === "id")
            finalMatch.push({
              $match: {
                _id: { [sField]: mediaID },
                acl: authCheck(user)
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
                [sortField]: { [sField]: lMedia[0][sortField] },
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
      }
      case "limit": {
        const unit = sQuery.criteria.op || "items";
        const n = Number(sQuery.criteria.value) || 0;

        if (LIMIT_UNIT_FIELD[unit]) {
          // Unit-based cap (minutes/hours/MB/GB): running-total the relevant field and keep
          // rows up to the threshold. Applied per fetch, consistent with $limit paging.
          const sumField = LIMIT_UNIT_FIELD[unit];
          const threshold = n * LIMIT_UNIT_MULTIPLIER[unit];

          finalLimit.push({
            $setWindowFields: {
              sortBy: { _id: 1 },
              output: {
                _cumulative: {
                  $sum: {
                    $convert: { input: `$${sumField}`, to: "double", onError: 0, onNull: 0 }
                  },
                  window: { documents: ["unbounded", "current"] }
                }
              }
            }
          });
          finalLimit.push({ $match: { _cumulative: { $lte: threshold } } });
        } else if (n > 0) {
          finalLimit.push({ $limit: n });
        }

        finalMatch.push({
          $match: { acl: authCheck(user) }
        });
        break;
      }
      case "match": {
        const field = sQuery.field;
        const op = sQuery.criteria.op;
        const value = coerceValue(op, sQuery.criteria.value);

        let opVal: unknown;
        if (op === "regex") opVal = { $regex: String(value ?? ""), $options: "i" };
        else if (op === "range" && Array.isArray(value)) opVal = { $gte: value[0], $lte: value[1] };
        else if (op && op !== "none") opVal = { [`$${op}`]: value };
        else opVal = value;

        finalQuery.push({
          $match: {
            [field]: opVal,
            acl: authCheck(user)
          }
        });

        break;
      }
    }
  }

  return { finalQuery, finalSort, finalMatch, finalLimit, isRandom };
};

// diskNumber/mediaNumber live in the `metadata` name/value array, not as top-level fields, so
// they can only be read after flattenMetadataQuery — which costs a full-collection scan. Pull
// them straight out of the array instead, keeping the album sort index-backed.
const metadataNumber = (name: string, fallback: number) => ({
  $convert: {
    input: {
      $arrayElemAt: [
        {
          $map: {
            input: {
              $filter: {
                input: "$metadata",
                as: "m",
                cond: { $eq: ["$$m.name", name] }
              }
            },
            as: "m",
            in: "$$m.value"
          }
        },
        0
      ]
    },
    to: "int",
    onError: fallback,
    onNull: fallback
  }
});

// Album members sort by disk, then track. Both collapse into one numeric key: disk * 1000 +
// track. A missing diskNumber falls back to 1 so single-disk albums share a disk with any
// tracks that do carry `diskNumber: 1`.
const albumOrder = {
  $add: [{ $multiply: [metadataNumber("diskNumber", 1), 1000] }, metadataNumber("mediaNumber", 0)]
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

// Give `mediaIDs` fresh, consecutive keys in a (non-smart) collection, immediately before or
// after the member holding `destinationOrder`. Members being moved are skipped when finding
// the neighbouring key, so the block takes the whole gap. Returns the updated media in the
// order given, or null when the collection is smart (its order comes from its rules).
const moveInCollection = async (
  playlistID: mongoose.Types.ObjectId | string,
  mediaIDs: (mongoose.Types.ObjectId | string)[],
  destinationOrder: string,
  after: boolean
) => {
  const collectionID = new mongoose.Types.ObjectId(playlistID);
  const ids = mediaIDs.map((id) => new mongoose.Types.ObjectId(id));
  const moving = new Set(ids.map((id) => id.toString()));
  const plistType = await MediaModel.findById(collectionID);

  if (plistType?.smart) return null;
  if (!ids.length) return [];

  let plist = await collectionMembers(collectionID);

  // Recompact the collection and re-anchor `destinationOrder` (a key, now stale) to the
  // drop target's position in the freshly keyed list.
  const reindex = async () => {
    const targetIdx = plist.findIndex((media) => media.order[0].order === destinationOrder);
    plist = await rebalanceCollection(collectionID);
    destinationOrder = targetIdx > -1 ? plist[targetIdx].order[0].order : "";
  };

  const ordersForDestination = () => {
    const nIdx = plist.findIndex((media) => media.order[0].order === destinationOrder);
    const stays = (media: { _id: mongoose.Types.ObjectId }) => !moving.has(media._id.toString());

    let prevOrder = "";
    let nextOrder = "";

    if (after) {
      prevOrder = destinationOrder;
      if (nIdx > -1) nextOrder = plist.slice(nIdx + 1).find(stays)?.order[0].order ?? "";
    } else {
      nextOrder = destinationOrder;
      if (nIdx > 0) prevOrder = plist.slice(0, nIdx).findLast(stays)?.order[0].order ?? "";
    }

    return generateOrders(prevOrder, nextOrder, ids.length);
  };

  // Migrate legacy keys before they reach generateOrders (which would otherwise throw).
  if (plist.some((media) => !isValidOrderKey(media.order[0].order))) await reindex();

  let nOrders = ordersForDestination();

  // Safety valve: a key grew too long (many inserts into the same gap) — recompact and retry.
  if (nOrders.some((order) => order.length > ORDER_KEY_MAX_LEN)) {
    await reindex();
    nOrders = ordersForDestination();
  }

  await MediaModel.bulkWrite(
    ids.map((id, i) => ({
      updateOne: {
        filter: { _id: id, "parents.parent": collectionID },
        update: { $set: { "parents.$.order": nOrders[i] } }
      }
    }))
  );

  const updated = await MediaModel.find({ _id: { $in: ids }, "parents.parent": collectionID })
    .populate({ path: "parents.parent", model: "Media" })
    .exec();
  const byID = new Map(updated.map((media) => [media._id.toString(), media]));

  return ids.map((id) => byID.get(id.toString())).filter((media) => media !== undefined);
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
      // A "selected by random" smart playlist returns its whole random selection in one
      // fetch; the outer page-limit must be skipped so it isn't truncated to a page.
      let smartIsRandom = false;
      let lMedia: Media[] = [];
      // flattenMetadataQuery ($addFields + $replaceRoot over the WHOLE collection) is
      // only needed by smart playlists, whose smartQuery can match/sort on flattened
      // metadata fields. Plain playlists/collections/albums/Library/Albums filter on
      // parents.parent (index-backed) or top-level fields, so flattening is pure
      // overhead there — and running it first forces a full collection scan. Default
      // to skipping it; the smart branch opts back in.
      let needsFlatten = false;

      if (mediaID) {
        // The cursor doc's order value: parents-filter for plain playlists, disk/track for
        // albums (read straight from `metadata` by albumOrder). Neither needs flattened
        // metadata, and lMedia is unused on the smart path (processSmartQuery reads its own
        // cursor), so no flattenMetadataQuery is needed here.
        lMedia = await MediaModel.aggregate([
          {
            $match: { _id: mediaID, acl: authCheck(context.locals.user) }
          },
          playlist.mediaType === MediaType.ALBUM
            ? { $addFields: { order: albumOrder } }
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
          ({
            finalQuery,
            finalSort,
            finalMatch,
            finalLimit,
            isRandom: smartIsRandom
          } = await processSmartQuery(
            playlist,
            plistType.smartQuery!,
            mediaID,
            context.locals.user
          ));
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

          // `_id` breaks ties so paging is stable when two members share an order key —
          // overlapping adds to the same collection can hand out the same key. A plain
          // `order > cursor` would skip every row sharing the cursor's key, and end the list
          // early when the rest of it all shares one.
          finalSort.push({
            $sort: {
              "order.order": 1,
              _id: 1
            }
          });

          if (mediaID) {
            const cursorOrder = (lMedia[0] as any)?.order?.[0]?.order;

            if (cursorOrder === undefined)
              throw new Error("Paging cursor is not a member of this playlist.");

            finalMatch.push({
              $match: {
                $or: [
                  { "order.order": { $gt: cursorOrder } },
                  { "order.order": cursorOrder, _id: { $gt: mediaID } }
                ]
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
          $addFields: { order: albumOrder }
        });

        // `_id` breaks ties so the sort is stable across paging fetches — disk/track keys are
        // only as unique as the tags, and an untagged album gives every track the same key.
        finalSort.push({
          $sort: {
            order: 1,
            _id: 1
          }
        });

        if (mediaID) {
          // Compound cursor matching the compound sort. A plain `order > cursor` would drop
          // every track sharing the cursor's key, truncating untagged albums to one page.
          finalMatch.push({
            $match: {
              $or: [
                { order: { $gt: (lMedia[0] as any).order } },
                { order: (lMedia[0] as any).order, _id: { $gt: mediaID } }
              ]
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
        // A random smart playlist returns its full random selection in one fetch, so the outer
        // page-limit is skipped (its size is already bounded by $sample / the limit rule).
        ...(limit > 0 && !smartIsRandom ? [{ $limit: limit }] : [])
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
  async addPlaylist(
    @Arg("name", () => String) name: string,
    @Arg("type", () => Int) type: number,
    @Arg("smart", () => Boolean, { nullable: true }) smart?: boolean,
    @Arg("smartQuery", () => [SmartQueryInput], { nullable: "itemsAndList" })
    smartQuery?: SmartQueryInput[]
  ) {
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
      description: "",
      smart: !!smart,
      smartQuery: smart ? (smartQuery ?? []) : []
    });

    const nMedia = await MediaModel.findById(insertRes.insertedId);
    if (nMedia) return nMedia;
    else throw new Error("Error adding playlist.");
  }

  // Set (or clear) the smart-playlist rules on an existing playlist/collection. Toggling
  // `smart` off leaves the media in place but stops it from being rule-driven.
  @Authorized()
  @Mutation(() => Media)
  async updatePlaylistRules(
    @Arg("mediaID", () => ID) mediaID: string,
    @Arg("smart", () => Boolean) smart: boolean,
    @Arg("smartQuery", () => [SmartQueryInput], { nullable: "itemsAndList" })
    smartQuery?: SmartQueryInput[]
  ) {
    const uMedia = await MediaModel.findByIdAndUpdate(
      mediaID,
      {
        smart,
        smartQuery: smart ? (smartQuery ?? []) : [],
        dateModified: new Date()
      },
      { new: true, populate: { path: "parents.parent", model: "Media" } }
    );

    if (uMedia) return uMedia;
    else throw new Error("Error updating playlist rules.");
  }

  @Authorized()
  @Mutation(() => Media)
  async reorderPlaylist(
    @Arg("playlist", () => PlaylistInput) playlist: PlaylistInput,
    @Arg("mediaID", () => ID) mediaID: mongoose.Types.ObjectId | string,
    @Arg("destinationOrder", () => String) destinationOrder: string,
    @Arg("after", () => Boolean) after: boolean
  ) {
    const moved = await moveInCollection(playlist.id, [mediaID], destinationOrder, after);

    if (moved === null) return [];
    if (moved.length) return moved[0];

    throw new Error("Update failed");
  }

  // Moves a block of items so they sit together, in the given order, beside the drop target.
  @Authorized()
  @Mutation(() => [Media])
  async reorderPlaylistItems(
    @Arg("playlist", () => PlaylistInput) playlist: PlaylistInput,
    @Arg("mediaID", () => [ID]) mediaID: (mongoose.Types.ObjectId | string)[],
    @Arg("destinationOrder", () => String) destinationOrder: string,
    @Arg("after", () => Boolean) after: boolean
  ) {
    const moved = await moveInCollection(playlist.id, mediaID, destinationOrder, after);

    if (moved === null) return [];
    if (moved.length) return moved;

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

    const collectionKey = collectionID.toString();
    const ids = [...new Set(mediaID.map(String))].filter((id) => id !== collectionKey);

    // Membership is a set: an item is in a collection or it isn't. Items that already are keep
    // their place and leave no key spent, so the next new item takes the key it didn't use.
    const members = await MediaModel.find(
      { _id: { $in: ids }, "parents.parent": collectionID },
      { _id: 1 }
    ).lean();
    const memberIDs = new Set(members.map((m) => m._id.toString()));

    // Keys are handed out in request order, exactly as one-at-a-time inserts would have.
    const writes = ids
      .filter((id) => !memberIDs.has(id))
      .map((id) => {
        const order = nOrder;

        switch (position) {
          case CollectionPositionType.FRONT:
            nOrder = generateOrder("", nOrder);
            break;
          case CollectionPositionType.BACK:
            nOrder = generateOrder(nOrder, "");
            break;
        }

        // The `$ne` guard makes membership the condition of the write itself, so a repeat add
        // racing this one (a double tap, a replayed offline mutation) can never land a second
        // `parents` entry for this collection. A duplicate entry would break reordering:
        // `parents.$` only ever updates the first match, so the stale copy keeps deciding
        // where the item sorts.
        return {
          updateOne: {
            filter: { _id: id, "parents.parent": { $ne: collectionID } },
            update: { $push: { parents: { parent: collectionID, order } } }
          }
        };
      });

    // One round trip for the whole batch rather than a write and a populate per item: a large
    // batch done item by item outlasted the clients' request timeout, and their retries then
    // failed identically until the change was parked.
    if (writes.length) await MediaModel.bulkWrite(writes, { ordered: false });

    const docs = await MediaModel.find({
      _id: { $in: ids },
      "parents.parent": collectionID
    }).populate({ path: "parents.parent", model: "Media" });
    const byID = new Map(docs.map((d) => [d._id.toString(), d]));

    nMedia = ids.flatMap((id) => byID.get(id) ?? []);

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
    collectionID = new mongoose.Types.ObjectId(collectionID);

    const ids = [...new Set(mediaID.map(String))];

    // One write for the whole batch; see addToCollection.
    await MediaModel.updateMany(
      { _id: { $in: ids } },
      { $pull: { parents: { parent: collectionID } } }
    );

    const docs = await MediaModel.find({ _id: { $in: ids } }).populate({
      path: "parents.parent",
      model: "Media"
    });
    const byID = new Map(docs.map((d) => [d._id.toString(), d]));
    const nMedia: Media[] = ids.flatMap((id) => byID.get(id) ?? []);

    return addLocation(nMedia);
  }
}
