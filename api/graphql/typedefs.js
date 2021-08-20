const { gql } = require('apollo-server-lambda');

module.exports = gql`
  type User{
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
  input RegisterInput{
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
  input MediaInput {
    size: Int!
    totalTime: Int!
    mediaNumber: Int!
    mediaCount: Int!
    year: Int!
    bitRate: Int!
    sampleRate: Int!
    artworkCount: Int!
    name: String!
    artist: String!
    albumArtist: String!
    album: String!
    genre: String!
    kind: String!
    rating: Int!
    location: String!
    mediaType: String!
  }
  type Media {
    id: ID!
    size: Int!
    totalTime: Int!
    mediaNumber: Int!
    mediaCount: Int!
    year: Int!
    dateModified: String!
    dateAdded: String!
    bitRate: Int!
    sampleRate: Int!
    playCount: Int!
    playDate: String!
    rating: Int!
    albumRating: Int!
    artworkCount: Int!
    name: String!
    artist: String!
    albumArtist: String!
    album: String!
    genre: String!
    kind: String!
    location: String!
    uploadUrl: String
  }
  type PlaylistItem {
    id: ID!
    item: Media!
    order: Int!
  }
  type Playlist {
    id: ID!
    name: String!
    media: [PlaylistItem]!
  }
  type Query {
    auth(username: String, email: String, phonenum: String, password: String!): User!
    getFollowing: [User]
    isFollowing(username: String!): Boolean!
    getUserInfo(username: String!): User!
    getPlaylists(limit: Int, offset: Int): [Playlist]!
    getPlaylistMedia(playlist: String!, limit: Int!, offset: Int): [PlaylistItem]!
    getMedia(limit: Int, offset: Int): [Media]!
  }
  type Mutation {
    register(registerInput: RegisterInput!): User!
    followUser(username: String!): Boolean!
    addMedia(media: [MediaInput]!): [Media]!
    addPlaylist(name: String!): [Media]!
    reorderPlaylist(playlist: String!, startMediaID: String!, endMediaID: String!): [PlaylistItem]!
    addPlay(mediaID: ID!): Media!
    changeRating(mediaID: ID!, rating: Int!): Media!
  }
`
