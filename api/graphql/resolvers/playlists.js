const jwt = require("jsonwebtoken");
const Playlist = require("../../models/Playlist");
const { UserInputError } = require("apollo-server-lambda");
const checkAuth = require("../../util/check-auth");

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
  },
  Mutation: {
    addPlaylist(_, { name }, context) {
      return;
    },
  },
};
