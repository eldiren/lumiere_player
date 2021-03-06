const tracksResolvers = require('./tracks');
const usersResolvers = require('./users');

module.exports = {
  User: {
    followerCount: (parent) => parent.followers.length,
    followingCount: (parent) => parent.following.length
  },
  Query: {
    ...usersResolvers.Query,
    ...tracksResolvers.Query
  },
  Mutation: {
    ...usersResolvers.Mutation,
    ...tracksResolvers.Mutation
  }
}
