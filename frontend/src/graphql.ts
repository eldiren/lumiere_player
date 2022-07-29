import { gql } from "urql/core";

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

export const getMediaQuery = gql`
  query getMedia($mediaID: ID!) {
    getMedia(mediaID: $mediaID) {
      id
      name
      mediaType
      tags
      parents {
        parent {
          id
          name
        }
        order
      }
      rating
      metadata {
        name
        value
      }
      bookmarks {
        time
        note
      }
      local
    }
  }
`;

export const getPlaylistMediaQuery = gql`
  query getPlaylistMedia(
    $playlist: PlaylistInput!
    $limit: Int!
    $mediaID: ID!
  ) {
    getPlaylistMedia(playlist: $playlist, limit: $limit, mediaID: $mediaID) {
      id
      name
      mediaType
      tags
      parents {
        parent {
          id
          name
        }
        order
      }
      rating
      metadata {
        name
        value
      }
      bookmarks {
        time
        note
      }
      local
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

export const getCollectionsQuery = gql`
  query getCollections($limit: Int, $offset: Int) {
    getCollections(limit: $limit, offset: $offset) {
      id
      name
      mediaType
      smart
    }
  }
`;

export const addPlayMutation = gql`
  mutation addPlay($mediaID: ID!) {
    addPlay(mediaID: $mediaID) {
      id
      metadata {
        name
        value
      }
    }
  }
`;

export const createMediaUrlsMutation = gql`
  mutation createMediaUrls($fileNames: [String]!) {
    createMediaUrls(fileNames: $fileNames)
  }
`;

export const reorderPlaylistMutation = gql`
  mutation reorderPlaylist(
    $playlist: PlaylistInput!
    $mediaID: String!
    $destinationOrder: String!
    $after: Boolean!
  ) {
    reorderPlaylist(
      playlist: $playlist
      mediaID: $mediaID
      destinationOrder: $destinationOrder
      after: $after
    ) {
      id
      parents {
        parent {
          id
          name
        }
        order
      }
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
      tags
      parents {
        order
      }
      rating
      metadata {
        name
        value
      }
      bookmarks {
        time
        note
      }
    }
  }
`;

export const addBookmarkMutation = gql`
  mutation addBookmark($mediaID: ID!, $note: String!, $time: Float!) {
    addBookmark(mediaID: $mediaID, note: $note, time: $time) {
      id
      bookmarks {
        time
        note
      }
    }
  }
`;

export const removeBookmarkMutation = gql`
  mutation removeBookmark($mediaID: ID!, $time: Float!) {
    removeBookmark(mediaID: $mediaID, time: $time) {
      id
      bookmarks {
        time
        note
      }
    }
  }
`;

export const updateMediaMutation = gql`
  mutation updateMedia($mediaID: [ID]!, $updates: [MediaUpdateInput]!) {
    updateMedia(mediaID: $mediaID, updates: $updates) {
      id
      name
      mediaType
      tags
      parents {
        parent {
          id
          name
        }
        order
      }
      rating
      metadata {
        name
        value
      }
      bookmarks {
        time
        note
      }
    }
  }
`;

export const addPlaylistMutation = gql`
  mutation addPlaylist($name: String!, $type: Int!) {
    addPlaylist(name: $name, type: $type) {
      id
      name
      mediaType
      tags
      parents {
        parent {
          id
          name
        }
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

export const addToCollectionMutation = gql`
  mutation addToCollection(
    $mediaID: [ID]!
    $collectionID: ID!
    $position: Int!
  ) {
    addToCollection(
      mediaID: $mediaID
      collectionID: $collectionID
      position: $position
    ) {
      id
      parents {
        parent {
          id
          name
        }
        order
      }
    }
  }
`;

export const deleteCollectionMutation = gql`
  mutation deleteCollection($mediaID: [ID]!, $collectionID: ID!) {
    deleteCollection(mediaID: $mediaID, collectionID: $collectionID) {
      id
      parents {
        parent {
          id
          name
        }
        order
      }
    }
  }
`;

export const addMediaFromFolderMutation = gql`
  mutation addMediaFromFolder($folder: String!) {
    addMediaFromFolder(folder: $folder)
  }
`;

export const deleteMediaMutation = gql`
  mutation deleteMedia($mediaID: [ID]!) {
    deleteMedia(mediaID: $mediaID) {
      id
    }
  }
`;
