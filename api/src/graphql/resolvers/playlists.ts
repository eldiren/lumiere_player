const mongoose = require("mongoose");
const Media = require("../../models/Media");
const {
  addLocation,
  MediaType,
  generateOrder,
  flattenMetadataQuery,
  CollectionPositionType,
} = require("../../util/media");

require("dotenv").config();

const processSmartQuery = async (playlist, smartQuery, mediaID) => {
  let finalQuery = [];
  let finalMatch = [];
  let finalSort = [];
  let finalLimit = [];

  const sortFound = smartQuery.findIndex((q) => q.operation === "sort") > -1;
  if (!sortFound) {
    smartQuery.push({
      operation: "sort",
      field: "id",
      criteria: {
        op: "none",
        value: -1,
      },
    });
  }

  for (let sIdx = 0; sIdx < smartQuery.length; sIdx++) {
    const sQuery = smartQuery[sIdx];

    switch (sQuery.operation) {
      case "sort":
        finalSort.push({
          $sort: {
            [sQuery.field]: sQuery.criteria.value,
          },
        });

        if (mediaID) {
          const sField = sQuery.criteria.value === -1 ? "$lt" : "$gt";
          if (sQuery.field === "id")
            finalMatch.push({
              $match: { id: { [sField]: mongoose.Types.ObjectId(mediaID) } },
            });
          else {
            const lMedia = await Media.aggregate([
              {
                $match: { _id: mongoose.Types.ObjectId(mediaID) },
              },
              ...flattenMetadataQuery,
              {
                $addFields: {
                  order: {
                    $filter: {
                      input: "$$ROOT.parents",
                      as: "p",
                      cond: {
                        $eq: [
                          "$$p.parent",
                          mongoose.Types.ObjectId(playlist.id),
                        ],
                      },
                    },
                  },
                },
              },
            ]).allowDiskUse(true);

            finalMatch.push({
              $match: { [sQuery.field]: { [sField]: lMedia[0][sQuery.field] } },
            });
          }
        }
        break;
      case "limit":
        finalLimit.push({
          $limit: sQuery.criteria.value,
        });
        break;
      case "match":
        let opVal = sQuery.criteria.op
          ? { [`$${sQuery.criteria.op}`]: sQuery.criteria.value }
          : sQuery.criteria.value;
        finalQuery.push({
          $match: {
            [sQuery.field]: opVal,
          },
        });

        break;
    }
  }

  return [finalQuery, finalSort, finalMatch, finalLimit];
};

module.exports = {
  Query: {
    async getPlaylists(_, { limit, offset }) {
      try {
        limit = limit ? limit : 0;
        const playlists = await Media.find({ mediaType: MediaType.PLAYLIST })
          .limit(limit)
          .skip(offset);

        return playlists;
      } catch (err) {
        throw new Error(err);
      }
    },
    async getCollections(_, { limit, offset }) {
      try {
        limit = limit ? limit : 0;
        offset = offset ? offset : 0;
        const playlists = await Media.find({
          $or: [
            { mediaType: MediaType.PLAYLIST },
            { mediaType: MediaType.COLLECTION },
          ],
        })
          .limit(limit)
          .skip(offset);

        return playlists;
      } catch (err) {
        throw new Error(err);
      }
    },
    async getPlaylistMedia(_, { playlist, limit, mediaID }) {
      try {
        limit = limit ? limit : 0;
        let finalQuery = [];
        let finalSort = [];
        let finalMatch = [];
        let finalLimit = [];
        let lMedia = undefined;

        if (mediaID) {
          lMedia = await Media.aggregate([
            {
              $match: { _id: mongoose.Types.ObjectId(mediaID) },
            },
            ...flattenMetadataQuery,
            playlist.mediaType === MediaType.ALBUM
              ? {
                  $addFields: {
                    order: {
                      $ifNull: [
                        {
                          $concat: [
                            { $toString: "$diskNumber" },
                            "-",
                            { $toString: "$mediaNumber" },
                          ],
                        },
                        { $ifNull: ["$mediaNumber", "$name"] },
                      ],
                    },
                  },
                }
              : {
                  $addFields: {
                    order: {
                      $filter: {
                        input: "$$ROOT.parents",
                        as: "p",
                        cond: {
                          $eq: [
                            "$$p.parent",
                            mongoose.Types.ObjectId(playlist.id),
                          ],
                        },
                      },
                    },
                  },
                },
          ]).allowDiskUse(true);
        }

        if (playlist.name === "Library") {
          if (mediaID)
            finalMatch.push({
              $match: { id: { $gt: mongoose.Types.ObjectId(mediaID) } },
            });
        } else if (playlist.name === "Albums") {
          if (mediaID)
            finalMatch.push({
              $match: {
                $and: [
                  { id: { $gt: mongoose.Types.ObjectId(mediaID) } },
                  { mediaType: MediaType.ALBUM },
                ],
              },
            });
          else finalQuery.push({ $match: { mediaType: MediaType.ALBUM } });
        } else if (
          [MediaType.PLAYLIST, MediaType.COLLECTION].includes(
            playlist.mediaType
          )
        ) {
          const plistType = await Media.findById(playlist.id);

          if (plistType.smart) {
            [finalQuery, finalSort, finalMatch, finalLimit] =
              await processSmartQuery(playlist, plistType.smartQuery, mediaID);
          } else {
            finalQuery.push({
              $match: {
                "parents.parent": mongoose.Types.ObjectId(playlist.id),
              },
            });

            finalQuery.push({
              $addFields: {
                order: {
                  $filter: {
                    input: "$$ROOT.parents",
                    as: "p",
                    cond: {
                      $eq: ["$$p.parent", mongoose.Types.ObjectId(playlist.id)],
                    },
                  },
                },
              },
            });

            finalSort.push({
              $sort: {
                "order.order": 1,
              },
            });

            if (mediaID) {
              finalMatch.push({
                $match: {
                  "order.order": { $gt: lMedia[0].order[0].order },
                },
              });
            }
          }
        } else if (playlist.mediaType === MediaType.ALBUM) {
          finalQuery.push({
            $match: { album: playlist.name },
          });

          finalQuery.push({
            $addFields: {
              order: {
                $ifNull: [
                  {
                    $concat: [
                      { $toString: "$diskNumber" },
                      "-",
                      { $toString: "$mediaNumber" },
                    ],
                  },
                  { $ifNull: ["$mediaNumber", "$name"] },
                ],
              },
            },
          });

          finalSort.push({
            $sort: {
              order: 1,
            },
          });

          if (mediaID) {
            finalMatch.push({
              $match: {
                order: { $gt: lMedia[0].order },
              },
            });
          }
        }

        const plist = await Media.aggregate([
          ...flattenMetadataQuery,
          ...finalQuery,
          {
            $set: {
              id: "$_id",
            },
          },
          {
            $unset: ["_id"],
          },
          ...finalSort,
          ...finalMatch,
          ...finalLimit,
          {
            $limit: limit,
          },
        ]).allowDiskUse(true);

        const media = await Media.populate(plist, { path: "parents.parent" });

        return addLocation(media);
      } catch (err) {
        throw new Error(err);
      }
    },
  },
  Mutation: {
    async addPlaylist(_, { name, type }) {
      const insertRes = await Media.collection.insertOne({
        dateModified: new Date(),
        dateAdded: new Date(),
        mediaType: type,
        rating: 0,
        name,
        metadata: [],
        tags: [],
        parents: [],
        bookmarks: [],
      });

      return { ...insertRes.ops[0], id: insertRes.ops[0]._id };
    },
    async reorderPlaylist(_, { playlist, mediaID, destinationOrder, after }) {
      const plistType = await Media.findById(playlist.id);

      let finalQuery = [];
      let finalSort = [];

      if (plistType.smart) {
        return [];
      } else {
        finalQuery.push({
          $match: {
            "parents.parent": mongoose.Types.ObjectId(playlist.id),
          },
        });

        finalQuery.push({
          $addFields: {
            order: {
              $filter: {
                input: "$$ROOT.parents",
                as: "p",
                cond: {
                  $eq: ["$$p.parent", mongoose.Types.ObjectId(playlist.id)],
                },
              },
            },
          },
        });

        finalSort.push({
          $sort: {
            "order.order": 1,
          },
        });
      }

      const plist = await Media.aggregate([
        ...flattenMetadataQuery,
        ...finalQuery,
        {
          $set: {
            id: "$_id",
          },
        },
        {
          $unset: ["_id"],
        },
        ...finalSort,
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

      const uMedia = await Media.findOneAndUpdate(
        {
          _id: mongoose.Types.ObjectId(mediaID),
          "parents.parent": mongoose.Types.ObjectId(playlist.id),
        },
        { $set: { "parents.$.order": nOrder } },
        { new: true, populate: { path: "parents.parent" } }
      );

      if (uMedia) return uMedia;

      throw new Error("Update failed");
    },
    async addToCollection(_, { mediaID, collectionID, position }) {
      let nMedia = [];
      let nOrder = "";
      let lastOrder = "";
      let firstOrder = "";
      let finalQuery = [];
      let finalSort = [];

      const plistType = await Media.findById(collectionID);

      if (!plistType.smart) {
        finalQuery.push({
          $match: {
            "parents.parent": mongoose.Types.ObjectId(collectionID),
          },
        });

        finalQuery.push({
          $addFields: {
            order: {
              $filter: {
                input: "$$ROOT.parents",
                as: "p",
                cond: {
                  $eq: ["$$p.parent", mongoose.Types.ObjectId(collectionID)],
                },
              },
            },
          },
        });

        finalSort.push({
          $sort: {
            "order.order": 1,
          },
        });
      } else {
        return [];
      }

      const plist = await Media.aggregate([
        ...flattenMetadataQuery,
        ...finalQuery,
        {
          $set: {
            id: "$_id",
          },
        },
        {
          $unset: ["_id"],
        },
        ...finalSort,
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

      for (let i = 0; i < mediaID.length; i++) {
        const uMedia = await Media.findByIdAndUpdate(
          mediaID[i],
          { $push: { parents: { parent: collectionID, order: nOrder } } },
          { new: true, populate: { path: "parents.parent" } }
        );

        switch (position) {
          case CollectionPositionType.FRONT:
            nOrder = generateOrder("", nOrder);
            break;
          case CollectionPositionType.BACK:
            nOrder = generateOrder(nOrder, "");
            break;
        }

        nMedia.push(uMedia);
      }

      return addLocation(nMedia);
    },
    async deleteCollection(_, { mediaID, collectionID }) {
      let nMedia = [];

      for (let i = 0; i < mediaID.length; i++) {
        const uMedia = await Media.findByIdAndUpdate(
          mediaID[i],
          { $pull: { parents: { parent: collectionID } } },
          { new: true, populate: { path: "parents.parent" } }
        );

        nMedia.push(uMedia);
      }

      return addLocation(nMedia);
    },
  },
};
