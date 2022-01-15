const Media = require("../../models/Media");
const mediautils = require("../../util/media");

require("dotenv").config();

module.exports = {
  Query: {
    async getPlaylists(_, { limit, offset }) {
      try {
        limit = limit ? limit : 0;
        const playlists = await Media.find({ mediaType: 2 })
          .limit(limit)
          .skip(offset);

        return playlists;
      } catch (err) {
        throw new Error(err);
      }
    },
    async getPlaylistMedia(_, { playlist, limit, offset }) {
      try {
        limit = limit ? limit : 0;
        if (playlist.name === "Library") {
          const plist = await Media.find({}).limit(limit).skip(offset);

          return mediautils.addLocation(plist);
        } else if (playlist.name === "Albums") {
          const albums = await Media.find({ mediaType: 3 })
            .limit(limit)
            .skip(offset);

          return albums;
        } else if (playlist.type === 2) {
          const plistType = await Media.findOne({ name: playlist.name });

          if (plistType.smart) {
            const smartQuery = JSON.parse(plistType.smartQuery);
            let finalQuery = {};
            if (smartQuery["sort"]) {
              finalQuery["$sort"] = smartQuery["sort"];
            }
            if (smartQuery["match"]) {
              finalQuery["$match"] = smartQuery["match"];
            }

            const plist = await Media.aggregate([
              {
                $addFields: {
                  metadataflat: {
                    $arrayToObject: {
                      $reduce: {
                        input: "$metadata",
                        initialValue: [],
                        in: {
                          $concatArrays: [
                            "$$value",
                            [
                              {
                                k: "$$this.name",
                                v: "$$this.value",
                              },
                            ],
                          ],
                        },
                      },
                    },
                  },
                },
              },
              {
                $replaceRoot: {
                  newRoot: {
                    $mergeObjects: ["$$ROOT", "$metadataflat"],
                  },
                },
              },
              finalQuery,
              { $skip: offset },
              {
                $limit: limit,
              },
              {
                $set: {
                  id: "$_id",
                  "parents.id": "$parents._id",
                },
              },
            ]);

            return mediautils.addLocation(plist);
          } else {
            const plist = await Media.aggregate([
              {
                $match: {
                  $and: [
                    {
                      name: playlist.name,
                    },
                    {
                      mediaType: 2,
                    },
                  ],
                },
              },
              {
                $lookup: {
                  from: "media",
                  localField: "_id",
                  foreignField: "parents._id",
                  as: "media",
                },
              },
              {
                $unwind: {
                  path: "$media",
                },
              },
              {
                $addFields: {
                  parents: {
                    $filter: {
                      input: "$$ROOT.media.parents",
                      as: "p",
                      cond: {
                        $eq: ["$$p._id", "$_id"],
                      },
                    },
                  },
                },
              },
              {
                $replaceRoot: {
                  newRoot: {
                    $mergeObjects: [
                      "$media",
                      {
                        parents: "$$ROOT.parents",
                      },
                    ],
                  },
                },
              },
              {
                $sort: {
                  "parents.order": 1,
                },
              },
              { $skip: offset },
              {
                $limit: limit,
              },
              {
                $unwind: {
                  path: "$parents",
                },
              },
              {
                $set: {
                  id: "$_id",
                  "parents.id": "$parents._id",
                },
              },
              {
                $set: {
                  parents: ["$parents"],
                },
              },
            ]);

            return mediautils.addLocation(plist);
          }
        } else if (playlist.type === 3) {
          const plist = await Media.aggregate([
            {
              $match: {
                metadata: {
                  $elemMatch: {
                    $and: [
                      {
                        name: "album",
                        value: playlist.name,
                      },
                    ],
                  },
                },
              },
            },
            {
              $addFields: {
                order: {
                  $filter: {
                    input: "$metadata",
                    as: "m",
                    cond: {
                      $eq: ["$$m.name", "mediaNumber"],
                    },
                  },
                },
              },
            },
            {
              $sort: {
                "order.value": 1,
              },
            },
            {
              $set: {
                id: "$_id",
              },
            },
            {
              $skip: offset,
            },
            {
              $limit: limit,
            },
          ]);

          return mediautils.addLocation(plist);
        }
      } catch (err) {
        throw new Error(err);
      }
    },
  },
  Mutation: {
    async addPlaylist(_, { name }, context) {
      return;
    },
    async reorderPlaylist(_, { playlist, startMediaID, endMediaID }) {
      const plist = await Playlist.findOne({ name: playlist });

      const startMedia = plist.media.filter(
        (media) => media.id === startMediaID
      )[0];
      const endMedia = plist.media.filter(
        (media) => media.id === endMediaID
      )[0];

      const uMedia = await Media.findOneAndUpdate(
        { name: playlist, media: { $elemMatch: { _id: startMediaID } } },
        { $set: { "media.$.order": endMedia.order } },
        { new: true, select: { media: { $elemMatch: { _id: startMediaID } } } }
      );
      const uMedia2 = await Playlist.findOneAndUpdate(
        { name: playlist, media: { $elemMatch: { _id: endMediaID } } },
        { $set: { "media.$.order": startMedia.order } },
        { new: true, select: { media: { $elemMatch: { _id: endMediaID } } } }
      );

      if (uMedia && uMedia2) return [uMedia.media[0], uMedia2.media[0]];

      throw new Error("Update failed");
    },
  },
};
