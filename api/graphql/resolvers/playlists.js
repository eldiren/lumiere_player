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

        if (playlist === "Songs") {
          const media = await Media.find().limit(limit).skip(offset);

          return media;
        } else {
          const plist = await Playlist.findOne({ name: playlist }).populate({
            path: "media",
            options: { limit: limit, skip: offset },
          });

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
