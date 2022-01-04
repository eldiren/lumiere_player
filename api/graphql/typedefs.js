const { gql } = require("apollo-server-lambda");
const Anything = require("./anytype");

module.exports = gql`
  scalar Anything
  enum MediaType {
    TRACK
    VIDEO
    COLLECTION
  }
  type User {
    id: ID!
    email: String!
    isVerified: Boolean!
    official: Boolean!
    firstName: String!
    lastName: String!
    phonenum: String!
    username: String!
    profileimg: String!
    dateOfBirth: String!
    gender: String!
    createdAt: String!
    token: String!
    followers: [User]!
    following: [User]!
    postCount: Int!
    followerCount: Int!
    followingCount: Int!
  }
  input RegisterInput {
    username: String!
    email: String!
    password: String!
    confirmPassword: String!
    firstName: String!
    lastName: String!
    phonenum: String!
    dateOfBirth: String!
    gender: String!
    seller: Boolean!
  }
  input MetadataInput {
    name: String!
    value: Anything!
  }
  input MediaParentInput {
    id: ID!
    order: Int!
  }
  input MediaInput {
    mediaType: Int!
    name: String!
    rating: Int!
    metadata: [MetadataInput]!
    tags: [String]!
    parents: [MediaParentInput]!
  }
  type MediaParent {
    id: ID!
    order: Int!
  }
  type Metadata {
    name: String!
    value: Anything!
  }
  type Bookmark {
    note: String!
    time: Int!
  }
  type Media {
    id: ID!
    mediaType: Int!
    parents: [MediaParent]!
    dateModified: String!
    dateAdded: String!
    name: String!
    rating: Int!
    metadata: [Metadata]!
    uploadUrl: String
    tags: [String]!
    bookmarks: [Bookmark]!
  }
  input PlaylistInput {
    name: String!
    type: Int!
  }
  type Query {
    auth(
      username: String
      email: String
      phonenum: String
      password: String!
    ): User!
    getFollowing: [User]
    isFollowing(username: String!): Boolean!
    getUserInfo(username: String!): User!
    getPlaylists(limit: Int, offset: Int): [Media]!
    getPlaylistMedia(
      playlist: PlaylistInput!
      limit: Int!
      offset: Int
    ): [Media]!
    getMedia(limit: Int, offset: Int): [Media]!
    search(query: String!, limit: Int!): [Media]!
  }
  type Mutation {
    register(registerInput: RegisterInput!): User!
    followUser(username: String!): Boolean!
    addMedia(media: [MediaInput]!): [Media]!
    addPlaylist(name: String!): [Media]!
    reorderPlaylist(
      playlist: PlaylistInput!
      startMediaID: String!
      endMediaID: String!
    ): [Media]!
    addPlay(mediaID: ID!): Media!
    changeRating(mediaID: ID!, rating: Int!): Media!
    addBookmark(mediaID: ID!, note: String!, time: Int!): Media!
    removeBookmark(mediaID: ID!, time: Int!): Media!
  }
`;
