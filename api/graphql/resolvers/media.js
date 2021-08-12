const Media = require("../../models/Media");

require("dotenv").config();

module.exports = {
  Query: {
    async getMedia(_, { limit, offset }) {
      try {
        limit = limit ? limit : 0;
        const media = await Media.find().limit(limit).skip(offset);

        return media;
      } catch (err) {
        throw new Error(err);
      }
    },
  },
  Mutation: {
    addMedia(_, { name, location }, context) {
      return;
    },
    async addPlay(_, { mediaID }) {
      const media = await Media.findByIdAndUpdate(
        mediaID,
        { $inc: { playCount: 1 }, playDate: new Date().toISOString() },
        { new: true }
      );
      return media;
    },
    async changeRating(_, { mediaID, rating }) {
      const nMedia = await Media.findByIdAndUpdate(
        mediaID,
        { $set: { rating } },
        { new: true }
      );

      if (nMedia) return nMedia;

      throw new Error("Media doesn't exist.");
    },
  },
};
