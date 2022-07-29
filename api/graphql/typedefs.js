const { gql } = require("apollo-server-lambda");
const Anything = require("./anytype");

module.exports = gql`
  scalar Anything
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
    parent: ID!
    order: Int!
  }
  input MediaInput {
    mediaType: Int!
    name: String!
    rating: Int!
    metadata: [MetadataInput]!
    tags: [String]!
    parents: [MediaParentInput]!
    smart: Boolean
    smartQuery: String
  }
  input MediaUpdateInput {
    name: String!
    value: Anything!
    edit: Int!
  }
  type MediaParent {
    parent: Media!
    order: String!
  }
  type Metadata {
    name: String!
    value: Anything!
  }
  type Bookmark {
    note: String!
    time: Float!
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
    tags: [String]!
    bookmarks: [Bookmark]!
    smart: Boolean
    smartQuery: String
    local: Boolean
  }
  input PlaylistInput {
    id: ID
    name: String!
    mediaType: Int!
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
    getCollections(limit: Int, offset: Int): [Media]!
    getPlaylistMedia(
      playlist: PlaylistInput!
      limit: Int!
      mediaID: ID!
    ): [Media]!
    getMedia(mediaID: ID!): Media!
    search(query: String!, limit: Int!): [Media]!
  }
  type Mutation {
    register(registerInput: RegisterInput!): User!
    followUser(username: String!): Boolean!
    addPlaylist(name: String!, type: Int!): Media!
    reorderPlaylist(
      playlist: PlaylistInput!
      mediaID: String!
      destinationOrder: String!
      after: Boolean!
    ): Media!
    addPlay(mediaID: ID!): Media!
    changeRating(mediaID: ID!, rating: Int!): Media!
    addBookmark(mediaID: ID!, note: String!, time: Float!): Media!
    removeBookmark(mediaID: ID!, time: Float!): Media!
    updateMedia(mediaID: [ID]!, updates: [MediaUpdateInput]!): [Media]!
    addToCollection(mediaID: [ID]!, collectionID: ID!, position: Int!): [Media]!
    deleteCollection(mediaID: [ID]!, collectionID: ID!): [Media]!
    createMediaUrls(fileNames: [String]!): [String]!
    addMediaFromFolder(folder: String!): Boolean!
    deleteMedia(mediaID: [ID]!): [Media]!
  }
`;
