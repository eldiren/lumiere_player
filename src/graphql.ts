import { gql } from '@apollo/client';

export const loginQuery = gql`
  query login(
    $username: String
    $email: String
    $phonenum: String
    $password: String!
  ) {
    auth(
      username: $username
      email: $email
      phonenum: $phonenum
      password: $password
    ) {
      id
      username
      email
      gender
      profileimg
      token
    }
  }
`;

export const registerMutation = gql`
  mutation register(
    $username: String!
    $password: String!
    $confirmPassword: String!
    $email: String!
    $firstName: String!
    $lastName: String!
    $phonenum: String!
    $gender: String!
    $dateOfBirth: String!
    $seller: Boolean!
  ) {
    register(
      registerInput: {
        username: $username
        password: $password
        confirmPassword: $confirmPassword
        email: $email
        firstName: $firstName
        lastName: $lastName
        phonenum: $phonenum
        gender: $gender
        dateOfBirth: $dateOfBirth
        seller: $seller
      }
    ) {
      id
      email
      phonenum
      username
      profileimg
      token
      sellerAccountUrl
    }
  }
`;

export const getFollowingQuery = gql`
  query getFollowing {
    getFollowing {
      id
      username
      email
      profileimg
    }
  }
`;

export const isFollowingQuery = gql`
  query isFollowing($username: String!) {
    isFollowing(username: $username)
  }
`;

export const getUserInfoQuery = gql`
  query getUserInfo($username: String!) {
    getUserInfo(username: $username) {
      profileimg
      postCount
      followerCount
      followingCount
    }
  }
`;

export const followUserMutation = gql`
  mutation followUser($username: String!) {
    followUser(username: $username)
  }
`;

export const getPlaylistMediaQuery = gql`
  query getPlaylistMedia($playlist: String!, $limit: Int!, $offset: Int) {
    getPlaylistMedia(playlist: $playlist, limit: $limit, offset: $offset) {
      id
      item {
        id
        totalTime
        mediaCount
        dateModified
        dateAdded
        bitRate
        sampleRate
        year
        mediaNumber
        playCount
        playDate
        rating
        name
        artist
        albumArtist
        album
        genre
        location
        kind
      }
      order
    }
  }
`;

export const getPlaylistsQuery = gql`
  query getPlaylists($limit: Int, $offset: Int) {
    getPlaylists(limit: $limit, offset: $offset) {
      id
      name
    }
  }
`;

export const addPlayMutation = gql`
  mutation addPlay($mediaID: ID!) {
    addPlay(mediaID: $mediaID) {
      id
      name
      playCount
      playDate
    }
  }
`;

export const addMediaMutation = gql`
  mutation addMedia($media: [MediaInput]!) {
    addMedia(media: $media) {
      id
      name
      location
      uploadUrl
    }
  }
`;

export const reorderPlaylistMutation = gql`
  mutation reorderPlaylist(
    $playlist: String!
    $startMediaID: String!
    $endMediaID: String!
  ) {
    reorderPlaylist(
      playlist: $playlist
      startMediaID: $startMediaID
      endMediaID: $endMediaID
    ) {
      id
      order
    }
  }
`;

export const changeRatingMutation = gql`
  mutation changeRating($mediaID: ID!, $rating: Int!){
    changeRating(mediaID: $mediaID, rating: $rating) {
      id
      rating
    }
  }`;
