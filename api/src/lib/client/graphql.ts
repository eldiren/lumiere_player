import { gql } from "graphql-tag";

export const loginMutation = gql`
  mutation login($authInput: AuthInput!) {
    auth(authInput: $authInput) {
      _id
      username
      email
      profileimg
      isAdmin
    }
  }
`;

export const registerMutation = gql`
  mutation register($registerInput: RegisterInput!) {
    register(registerInput: $registerInput) {
      _id
      email
      username
      profileimg
      isAdmin
    }
  }
`;

export const logoutMutation = gql`
  mutation logout {
    logout
  }
`;

export const getFollowingQuery = gql`
  query getFollowing {
    getFollowing {
      _id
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
  query getUserInfo($username: String, $id: ID) {
    getUserInfo(username: $username, id: $id) {
      _id
      username
      email
      profileimg
      isAdmin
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
      _id
      name
      mediaType
      smart
      smartQuery {
        operation
        field
        criteria {
          op
          value
        }
      }
      tags
      parents {
        parent {
          _id
          mediaType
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
      artwork
      description
    }
  }
`;

export const getPlaylistMediaQuery = gql`
  query getPlaylistMedia($playlist: PlaylistInput!, $limit: Int!, $mediaID: ID!) {
    getPlaylistMedia(playlist: $playlist, limit: $limit, mediaID: $mediaID) {
      _id
      name
      mediaType
      smart
      tags
      parents {
        parent {
          _id
          mediaType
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
      artwork
      description
    }
  }
`;

export const getMediaByTypeQuery = gql`
  query getMediaByType($mediaType: [Int!]!, $limit: Int, $offset: Int) {
    getMediaByType(mediaType: $mediaType, limit: $limit, offset: $offset) {
      _id
      name
      mediaType
      smart
      smartQuery {
        operation
        field
        criteria {
          op
          value
        }
      }
      tags
      parents {
        parent {
          _id
          mediaType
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
      artwork
      description
    }
  }
`;

export const addPlayMutation = gql`
  mutation addPlay($mediaID: ID!, $listenBrainzToken: String) {
    addPlay(mediaID: $mediaID, listenBrainzToken: $listenBrainzToken) {
      _id
      parents {
        parent {
          _id
          mediaType
          name
        }
        order
      }
      metadata {
        name
        value
      }
    }
  }
`;

export const getRecommendationsQuery = gql`
  query getRecommendations($listenBrainzToken: String, $limit: Int) {
    getRecommendations(listenBrainzToken: $listenBrainzToken, limit: $limit) {
      albums {
        inLibrary
        source
        media {
          _id
          name
          mediaType
          rating
          parents {
            parent {
              _id
              mediaType
              name
            }
            order
          }
          metadata {
            name
            value
          }
          artwork
        }
      }
      artists {
        inLibrary
        source
        media {
          _id
          name
          mediaType
          rating
          metadata {
            name
            value
          }
          artwork
        }
      }
      songs {
        inLibrary
        source
        media {
          _id
          name
          mediaType
          rating
          parents {
            parent {
              _id
              mediaType
              name
            }
            order
          }
          metadata {
            name
            value
          }
          artwork
        }
      }
    }
  }
`;

export const createMediaUrlsMutation = gql`
  mutation createMediaUrls($fileNames: [String]!) {
    createMediaUrls(fileNames: $fileNames)
  }
`;

export const createArtUrlsMutation = gql`
  mutation createArtUrls($fileNames: [String]!) {
    createArtUrls(fileNames: $fileNames)
  }
`;

export const findArtworkQuery = gql`
  query findArtwork($album: String!, $artist: String) {
    findArtwork(album: $album, artist: $artist) {
      url
      thumbnail
      source
      title
      artist
      size
    }
  }
`;

export const fetchArtworkQuery = gql`
  query fetchArtwork($url: String!) {
    fetchArtwork(url: $url)
  }
`;

export const createSubtitleUrlsMutation = gql`
  mutation createSubtitleUrls($fileNames: [String]!) {
    createSubtitleUrls(fileNames: $fileNames)
  }
`;

export const reorderPlaylistMutation = gql`
  mutation reorderPlaylist(
    $playlist: PlaylistInput!
    $mediaID: ID!
    $destinationOrder: String!
    $after: Boolean!
  ) {
    reorderPlaylist(
      playlist: $playlist
      mediaID: $mediaID
      destinationOrder: $destinationOrder
      after: $after
    ) {
      _id
      parents {
        parent {
          _id
          mediaType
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
      _id
      parents {
        parent {
          _id
          mediaType
          name
        }
        order
      }
      rating
    }
  }
`;

export const getSearchResultsQuery = gql`
  query search($query: String!, $limit: Int!, $offset: Int!, $youtube: Boolean, $adult: Boolean) {
    search(query: $query, limit: $limit, offset: $offset, youtube: $youtube, adult: $adult) {
      _id
      name
      mediaType
      tags
      parents {
        parent {
          _id
          mediaType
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
      artwork
      description
    }
  }
`;

export const addBookmarkMutation = gql`
  mutation addBookmark($mediaID: ID!, $note: String!, $time: Float!, $ytID: String) {
    addBookmark(mediaID: $mediaID, note: $note, time: $time, ytID: $ytID) {
      _id
      bookmarks {
        time
        note
      }
      artwork
      description
    }
  }
`;

export const removeBookmarkMutation = gql`
  mutation removeBookmark($mediaID: ID!, $time: Float!) {
    removeBookmark(mediaID: $mediaID, time: $time) {
      _id
      bookmarks {
        time
        note
      }
    }
  }
`;

export const updateBookmarkMutation = gql`
  mutation updateBookmark($mediaID: ID!, $time: Float!, $note: String!) {
    updateBookmark(mediaID: $mediaID, time: $time, note: $note) {
      _id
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
      _id
      name
      mediaType
      tags
      parents {
        parent {
          _id
          mediaType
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
      artwork
      description
    }
  }
`;

export const addPlaylistMutation = gql`
  mutation addPlaylist(
    $name: String!
    $type: Int!
    $smart: Boolean
    $smartQuery: [SmartQueryInput]
  ) {
    addPlaylist(name: $name, type: $type, smart: $smart, smartQuery: $smartQuery) {
      _id
      name
      mediaType
      smart
      smartQuery {
        operation
        field
        criteria {
          op
          value
        }
      }
      tags
      parents {
        parent {
          _id
          mediaType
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

export const updatePlaylistRulesMutation = gql`
  mutation updatePlaylistRules($mediaID: ID!, $smart: Boolean!, $smartQuery: [SmartQueryInput]) {
    updatePlaylistRules(mediaID: $mediaID, smart: $smart, smartQuery: $smartQuery) {
      _id
      name
      mediaType
      smart
      smartQuery {
        operation
        field
        criteria {
          op
          value
        }
      }
      tags
      parents {
        parent {
          _id
          mediaType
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
  mutation addToCollection($mediaID: [ID]!, $collectionID: ID!, $position: Int!) {
    addToCollection(mediaID: $mediaID, collectionID: $collectionID, position: $position) {
      _id
      parents {
        parent {
          _id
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
      _id
      parents {
        parent {
          _id
          name
        }
        order
      }
    }
  }
`;

export const addMediaMutation = gql`
  mutation addMedia($media: [MediaInput!]!, $testRun: Boolean) {
    addMedia(media: $media, testRun: $testRun) {
      _id
      name
      mediaType
      tags
      parents {
        parent {
          _id
          mediaType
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
      artwork
      description
    }
  }
`;

export const deleteMediaMutation = gql`
  mutation deleteMedia($mediaID: [ID]!, $deleteChildren: Boolean) {
    deleteMedia(mediaID: $mediaID, deleteChildren: $deleteChildren) {
      _id
    }
  }
`;

export const getDeletedMediaQuery = gql`
  query getDeletedMedia {
    getDeletedMedia {
      _id
      name
      mediaType
      smart
      tags
      parents {
        parent {
          _id
          mediaType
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
      artwork
      description
    }
  }
`;

export const restoreMediaMutation = gql`
  mutation restoreMedia($mediaID: [ID]!) {
    restoreMedia(mediaID: $mediaID) {
      _id
    }
  }
`;

export const emptyTrashMutation = gql`
  mutation emptyTrash {
    emptyTrash
  }
`;

export const getUsersQuery = gql`
  query getUsers {
    getUsers {
      _id
      username
    }
  }
`;

export const setPermissionsMutation = gql`
  mutation setPermissionsMutation(
    $principleID: ID!
    $mediaID: [ID]!
    $recursive: Boolean!
    $roles: [Int]!
  ) {
    setPermissions(
      principleID: $principleID
      mediaID: $mediaID
      recursive: $recursive
      roles: $roles
    ) {
      _id
      name
      mediaType
      tags
      parents {
        parent {
          _id
          mediaType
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
