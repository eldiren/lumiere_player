const mediaResolvers = require("./media");
const playlistsResolvers = require("./playlists");
const usersResolvers = require("./users");

module.exports = {
  User: {
    followerCount: (parent) => parent.followers.length,
    followingCount: (parent) => parent.following.length,
  },
  Query: {
    ...usersResolvers.Query,
    ...mediaResolvers.Query,
    ...playlistsResolvers.Query,
  },
  Mutation: {
    ...usersResolvers.Mutation,
    ...mediaResolvers.Mutation,
    ...playlistsResolvers.Mutation,
  },
};
