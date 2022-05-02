const Media = require("../../models/Media");
const { addLocation, MediaType } = require("../../util/media");
const mongoose = require("mongoose");

require("dotenv").config();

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
        let finalQuery = [];
        let finalSort = [];

        if (playlist.name === "Library") {
          // nothing has to be done fetch everything
        } else if (playlist.name === "Albums") {
          finalQuery.push({ $match: { mediaType: MediaType.ALBUM } });
        } else if (
          [MediaType.PLAYLIST, MediaType.COLLECTION].includes(
            playlist.mediaType
          )
        ) {
          const plistType = await Media.findById(playlist.id);

          if (plistType.smart) {
            const smartQuery = JSON.parse(plistType.smartQuery);
            if (smartQuery["sort"]) {
              finalSort.push({ $sort: smartQuery["sort"] });
            }
            if (smartQuery["match"]) {
              finalQuery.push({ $match: smartQuery["match"] });
            }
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
        } else if (playlist.mediaType === MediaType.ALBUM) {
          finalQuery.push({
            $match: { album: playlist.name },
          });

          finalSort.push({
            $sort: {
              mediaNumber: 1,
            },
          });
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
          ...finalQuery,
          {
            $set: {
              id: "$_id",
            },
          },
          {
            $set: {
              id: "$_id",
            },
          },
          {
            $unset: ["_id"],
          },
          ...finalSort,
          { $skip: offset },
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
    async reorderPlaylist(_, { playlist, startMediaID, endMediaID }) {
      const plist = await Playlist.findOne({ name: playlist });

      const startMedia = plist.media.filter(
        (media) => media.id === startMediaID
      )[0];
      const endMedia = plist.media.filter(
        (media) => media.id === endMediaID
      )[0];

      const uMedia = await Media.findOneAndUpdate(
        { _id: startMedia.id },
        { $set: { "media.$.order": endMedia.order } },
        { new: true, select: { media: { $elemMatch: { _id: startMediaID } } } }
      );

      const uMediaColl = Media.updateMany({"parents.parent": playlist.id, "parents.order": {$gte: startMedia.order}}, {$inc:{"parents.order":1}})

      if (uMedia && uMedia2) return [uMedia.media[0], uMedia2.media[0]];

      throw new Error("Update failed");
    },
  },
};
