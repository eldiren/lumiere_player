const Media = require("../../models/Media");
const Playlist = require("../../models/Playlist");

require("dotenv").config();

module.exports = {
  Query: {
    async getPlaylists(_, { limit, offset }) {
      try {
        limit ? limit : (limit = 0);
        const playlists = await Playlist.find().limit(limit).skip(offset);

        return playlists;
      } catch (err) {
        throw new Error(err);
      }
    },
    async getPlaylistMedia(_, { playlist, limit, offset }) {
      try {
        limit ? limit : (limit = 0);
        if (playlist === "Albums") {
          const albums = await Media.aggregate([
            { $group: { _id: "$album" } },
            { $group: { _id: null, albums: { $push: "$_id" } } },
            { $project: { albums: { $slice: ["$albums", offset, limit] } } },
          ]);

          const plist = await Media.aggregate([
            { $match: { album: { $in: albums[0].albums } } },
            { $addFields: {id: "$$ROOT._id"}},
            {
              $group: {
                _id: null,
                media: {
                  $push: {
                    id: "$$ROOT._id",
                    order: "$mediaNumber",
                    item: "$$ROOT",
                  },
                },
              },
            },
          ]);

          return plist[0].media;
        } else {
          const plist = await Playlist.findOne(
            { name: playlist },
            { media: { $slice: [offset, limit] } }
          ).populate("media.item");

          return plist.media;
        }
      } catch (err) {
        throw new Error(err);
      }
    },
  },
  Mutation: {
    addPlaylist(_, { name }, context) {
      return;
    },
  },
};
