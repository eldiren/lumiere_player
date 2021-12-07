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
  mutation register($registerInput: RegisterInput!) {
    register(registerInput: $registerInput) {
      id
      email
      phonenum
      username
      profileimg
      token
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
  query getPlaylistMedia(
    $playlist: PlaylistInput!
    $limit: Int!
    $offset: Int
  ) {
    getPlaylistMedia(playlist: $playlist, limit: $limit, offset: $offset) {
      id
      name
      mediaType
      parents {
        order
      }
      rating
      metadata {
        name
        value
      }
    }
  }
`;

export const getPlaylistsQuery = gql`
  query getPlaylists($limit: Int, $offset: Int) {
    getPlaylists(limit: $limit, offset: $offset) {
      id
      name
      mediaType
    }
  }
`;

export const addPlayMutation = gql`
  mutation addPlay($mediaID: ID!) {
    addPlay(mediaID: $mediaID) {
      id
      name
      metadata {
        name
        value
      }
    }
  }
`;

export const addMediaMutation = gql`
  mutation addMedia($media: [MediaInput]!) {
    addMedia(media: $media) {
      id
      name
      metadata {
        name
        value
      }
      uploadUrl
    }
  }
`;

export const reorderPlaylistMutation = gql`
  mutation reorderPlaylist(
    $playlist: PlaylistInput!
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
  mutation changeRating($mediaID: ID!, $rating: Int!) {
    changeRating(mediaID: $mediaID, rating: $rating) {
      id
      rating
    }
  }
`;

export const getSearchResultsQuery = gql`
  query search($query: String!, $limit: Int!) {
    search(query: $query, limit: $limit) {
      id
      name
      mediaType
      parents {
        order
      }
      rating
      metadata {
        name
        value
      }
    }
  }
`;
