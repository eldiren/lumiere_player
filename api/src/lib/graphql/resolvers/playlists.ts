import mongoose, { Document } from "mongoose";
import { Media, MediaModel, SmartQuery } from "$lib/server/models/Media";
import { authCheck } from "$lib/server/util/check-auth";
import type { Context, User } from "$lib/server/models/User";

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
  flattenMetadataQuery,
  CollectionPositionType
} from "$lib/server/util/media";
import { GraphQLError } from "graphql";

@InputType()
class PlaylistInput {
  @Field(() => ID)
  id!: mongoose.Types.ObjectId;

  @Field(() => String)
  name!: string;

  @Field(() => Int)
  mediaType!: number;
}

const updateAncestors = async (media: Media) => {
  for (let pIdx = 0; pIdx < media.parents.length; pIdx++) {
    const ancestors: mongoose.Types.ObjectId[] = [];
    const parents = [media.parents[pIdx]];

    while (parents.length) {
      const p = parents.pop();

      if (p?.parent === media._id) {
        await MediaModel.findByIdAndUpdate(media._id, {
          $pull: { parents: { parent: p?.parent } }
        });

        continue;
      }

      const pItem = await MediaModel.findById(p?.parent);

      if (pItem) {
        ancestors.push(pItem._id);
        parents.push(...pItem.parents);
      }
    }

    await MediaModel.updateOne(
      {
        _id: media._id,
        "parents.parent": media.parents[pIdx].parent
      },
      { $set: { "parents.$.ancestors": ancestors } }
    );
  }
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

@Resolver()
export class PlaylistsResolvers {
  @Authorized()
  @Query(() => [Media])
  async getPlaylists(
    @Ctx() context: Context,
    @Arg("limit", () => Int, { nullable: true }) limit?: number,
    @Arg("offset", () => Int, { nullable: true }) offset?: number
  ) {
    if (!context.locals.user && !context.locals.session)
      throw new GraphQLError("Unauthorized, not logged in");

    try {
      limit = limit ? limit : 0;
      offset = offset ? offset : 0;

      const playlists = await MediaModel.find({
        acl: authCheck(context.locals.user),
        mediaType: MediaType.PLAYLIST
      })
        .limit(limit)
        .skip(offset);

      return playlists;
    } catch (err) {
      throw new Error(String(err));
    }
  }

  @Authorized()
  @Query(() => [Media])
  async getCollections(
    @Ctx() context: Context,
    @Arg("limit", () => Int, { nullable: true }) limit?: number,
    @Arg("offset", () => Int, { nullable: true }) offset?: number
  ) {
    if (!context.locals.user && !context.locals.session)
      throw new GraphQLError("Unauthorized, not logged in");

    try {
      limit = limit ? limit : 0;
      offset = offset ? offset : 0;
      const playlists = await MediaModel.find({
        $or: [{ mediaType: MediaType.PLAYLIST }, { mediaType: MediaType.COLLECTION }],
        acl: authCheck(context.locals.user)
      })
        .sort({ name: 1 })
        .limit(limit)
        .skip(offset);

      return playlists;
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

      if (mediaID) {
        lMedia = await MediaModel.aggregate([
          {
            $match: { _id: mediaID, acl: authCheck(context.locals.user) }
          },
          ...flattenMetadataQuery,
          playlist.mediaType === MediaType.ALBUM
            ? {
                $addFields: {
                  order: {
                    $ifNull: [
                      {
                        $concat: [{ $toString: "$diskNumber" }, "-", { $toString: "$mediaNumber" }]
                      },
                      { $ifNull: ["$mediaNumber", "$name"] }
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
              $ifNull: [
                {
                  $concat: [{ $toString: "$diskNumber" }, "-", { $toString: "$mediaNumber" }]
                },
                { $ifNull: ["$mediaNumber", "$name"] }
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
        ...flattenMetadataQuery,
        ...finalQuery,
        ...finalSort,
        ...finalMatch,
        ...finalLimit,
        {
          $limit: limit
        }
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
    const plistType = await MediaModel.findById(playlist.id);

    let finalQuery: any[] = [];
    let finalSort: any[] = [];

    if (plistType?.smart) {
      return [];
    } else {
      finalQuery.push({
        $match: {
          "parents.parent": new mongoose.Types.ObjectId(playlist.id)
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
    }

    const plist = await MediaModel.aggregate([
      ...flattenMetadataQuery,
      ...finalQuery,
      ...finalSort
    ]).allowDiskUse(true);

    const nIdx = plist.findIndex((media) => media.order[0].order === destinationOrder);

    const prevOrder = after
      ? destinationOrder
      : nIdx - 1 > -1
        ? plist[nIdx - 1].order[0].order
        : "";
    const nextOrder = after
      ? nIdx + 1 < plist.length
        ? plist[nIdx + 1].order[0].order
        : ""
      : destinationOrder;

    const nOrder = generateOrder(prevOrder, nextOrder);

    const uMedia = await MediaModel.findOneAndUpdate(
      {
        _id: mediaID,
        "parents.parent": new mongoose.Types.ObjectId(playlist.id)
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
    let finalQuery: mongoose.PipelineStage[] = [];
    let finalSort: mongoose.PipelineStage[] = [];
    let ancestors: mongoose.Types.ObjectId[] = [];

    collectionID = new mongoose.Types.ObjectId(collectionID);

    const plistType = await MediaModel.findById(collectionID);

    if (!plistType?.smart) {
      finalQuery.push({
        $match: {
          "parents.parent": collectionID
        }
      });

      finalQuery.push({
        $addFields: {
          order: {
            $filter: {
              input: "$$ROOT.parents",
              as: "p",
              cond: {
                $eq: ["$$p.parent", collectionID]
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
    } else {
      return [];
    }

    const plist = await MediaModel.aggregate([
      ...flattenMetadataQuery,
      ...finalQuery,
      ...finalSort
    ]).allowDiskUse(true);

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

    ancestors.push(plistType!._id);
    let parents = plistType!.parents.slice();

    while (parents.length) {
      const p = parents.pop();
      const pMedia = await MediaModel.findById(p?.parent);

      if (pMedia) {
        ancestors.push(pMedia._id);
        parents.push(...pMedia.parents);
      }
    }

    for (let i = 0; i < mediaID.length; i++) {
      if (collectionID.toString() === mediaID[i]) continue;

      const uMedia = await MediaModel.findByIdAndUpdate(
        mediaID[i],
        {
          $push: {
            parents: { parent: collectionID, ancestors, order: nOrder }
          }
        },
        { new: true, populate: { path: "parents.parent", model: "Media" } }
      );

      const uMediaAncestors = await MediaModel.find({
        "parents.ancestors": mediaID[i]
      });

      for (let i = 0; i < uMediaAncestors.length; i++) {
        await updateAncestors(uMediaAncestors[i]);
      }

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

      const uMediaAncestors = await MediaModel.find({
        "parents.ancestors": mediaID[i]
      });

      for (let i = 0; i < uMediaAncestors.length; i++) {
        await updateAncestors(uMediaAncestors[i]);
      }

      if (uMedia) nMedia.push(uMedia);
    }

    return addLocation(nMedia);
  }
}
