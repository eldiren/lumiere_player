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
    mediaType: String!
    fileFolderCount: Int!
    libraryFolderCount: Int!
    name: String!
    artist: String!
    albumArtist: String!
    album: String!
    genre: String!
    kind: String!
    location: String!
  }
  type Album {
    mediaCount: Int!
    year: Int!
    albumRating: Int!
    name: String!
    artist: String!
    albumArtist: String!
    genre: String!
    media: [Media]!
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
    getAlbums: [Album]!
  }
  type Mutation {
    register(registerInput: RegisterInput): User!
    followUser(username: String!): Boolean!
    addMedia(name: String!, location: String!): [Media]!
    addPlaylist(name: String!): [Media]!
    addPlay(mediaID: ID!): Media!
  }
`
