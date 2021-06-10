const jwt = require("jsonwebtoken");
const Track = require("../../models/Track");
const { UserInputError } = require("apollo-server-lambda");
const checkAuth = require("../../util/check-auth");

require("dotenv").config();

module.exports = {
  Query: {
    async getTracks(_, { limit, offset }) {
      try {
        limit ? limit : (limit = 0);
        const tracks = await Track.find().limit(limit).skip(offset);

        return tracks;
      } catch (err) {
        throw new Error(err);
      }
    },
    async getAlbums() {
      try {
        const tracks = await Track.find();

        return tracks;
      } catch (err) {
        throw new Error(err);
      }
    },
  },
  Mutation: {
    addTrack(_, { name, location }, context) {
      return;
    },
  },
};
