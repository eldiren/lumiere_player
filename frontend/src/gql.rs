//! GraphQL documents. Kept in step with `frontend/src/graphql.ts` and the expo client.

// The selection every full media read shares.
macro_rules! media_fields {
    () => {
        "_id name mediaType smart tags parents { parent { _id mediaType name } order } rating \
         metadata { name value } bookmarks { time note } artwork description"
    };
}

macro_rules! smart_fields {
    () => {
        "smartQuery { operation field criteria { op value } }"
    };
}

pub const LOGIN: &str = "mutation login($authInput: AuthInput!) { auth(authInput: $authInput) { \
     _id username email profileimg isAdmin } }";

pub const REGISTER: &str = "mutation register($registerInput: RegisterInput!) { \
     register(registerInput: $registerInput) { _id email username profileimg isAdmin } }";

pub const LOGOUT: &str = "mutation logout { logout }";

pub const STORAGE_PREFIX: &str = "query storagePrefix { storagePrefix }";

pub const GET_USER_INFO: &str = "query getUserInfo($username: String, $id: ID) { \
     getUserInfo(username: $username, id: $id) { _id username email profileimg isAdmin } }";

pub const GET_MEDIA: &str = concat!(
    "query getMedia($mediaID: ID!) { getMedia(mediaID: $mediaID) { ",
    media_fields!(),
    " ",
    smart_fields!(),
    " } }"
);

pub const GET_PLAYLIST_MEDIA: &str = concat!(
    "query getPlaylistMedia($playlist: PlaylistInput!, $limit: Int!, $mediaID: ID!) { \
     getPlaylistMedia(playlist: $playlist, limit: $limit, mediaID: $mediaID) { ",
    media_fields!(),
    " } }"
);

pub const GET_MEDIA_BY_TYPE: &str = concat!(
    "query getMediaByType($mediaType: [Int!]!, $limit: Int, $offset: Int) { \
     getMediaByType(mediaType: $mediaType, limit: $limit, offset: $offset) { ",
    media_fields!(),
    " ",
    smart_fields!(),
    " } }"
);

pub const ADD_PLAY: &str = "mutation addPlay($mediaID: ID!, $listenBrainzToken: String) { \
     addPlay(mediaID: $mediaID, listenBrainzToken: $listenBrainzToken) { _id \
     parents { parent { _id mediaType name } order } metadata { name value } } }";

pub const GET_RECOMMENDATIONS: &str = "query getRecommendations($listenBrainzToken: String, $limit: Int) { \
     getRecommendations(listenBrainzToken: $listenBrainzToken, limit: $limit) { \
     albums { inLibrary source media { _id name mediaType rating \
     parents { parent { _id mediaType name } order } metadata { name value } artwork } } \
     artists { inLibrary source media { _id name mediaType rating metadata { name value } artwork } } \
     songs { inLibrary source media { _id name mediaType rating \
     parents { parent { _id mediaType name } order } metadata { name value } artwork } } } }";

pub const CREATE_MEDIA_URLS: &str =
    "mutation createMediaUrls($fileNames: [String]!) { createMediaUrls(fileNames: $fileNames) }";

pub const CREATE_ART_URLS: &str =
    "mutation createArtUrls($fileNames: [String]!) { createArtUrls(fileNames: $fileNames) }";

pub const CREATE_SUBTITLE_URLS: &str = "mutation createSubtitleUrls($fileNames: [String]!) { \
     createSubtitleUrls(fileNames: $fileNames) }";

pub const FIND_ARTWORK: &str = "query findArtwork($album: String!, $artist: String) { \
     findArtwork(album: $album, artist: $artist) { url thumbnail source title artist size } }";

pub const FETCH_ARTWORK: &str = "query fetchArtwork($url: String!) { fetchArtwork(url: $url) }";

pub const REORDER_PLAYLIST: &str = "mutation reorderPlaylist($playlist: PlaylistInput!, \
     $mediaID: ID!, $destinationOrder: String!, $after: Boolean!) { \
     reorderPlaylist(playlist: $playlist, mediaID: $mediaID, \
     destinationOrder: $destinationOrder, after: $after) { _id \
     parents { parent { _id mediaType name } order } } }";

pub const REORDER_PLAYLIST_ITEMS: &str = "mutation reorderPlaylistItems($playlist: PlaylistInput!, \
     $mediaID: [ID!]!, $destinationOrder: String!, $after: Boolean!) { \
     reorderPlaylistItems(playlist: $playlist, mediaID: $mediaID, \
     destinationOrder: $destinationOrder, after: $after) { _id \
     parents { parent { _id mediaType name } order } } }";

pub const CHANGE_RATING: &str = "mutation changeRating($mediaID: ID!, $rating: Int!) { \
     changeRating(mediaID: $mediaID, rating: $rating) { _id \
     parents { parent { _id mediaType name } order } rating } }";

pub const SEARCH: &str = "query search($query: String!, $limit: Int!, $offset: Int!, \
     $youtube: Boolean, $adult: Boolean) { search(query: $query, limit: $limit, \
     offset: $offset, youtube: $youtube, adult: $adult) { _id name mediaType tags \
     parents { parent { _id mediaType name } order } rating metadata { name value } \
     bookmarks { time note } artwork description } }";

pub const ADD_BOOKMARK: &str = "mutation addBookmark($mediaID: ID!, $note: String!, \
     $time: Float!, $ytID: String) { addBookmark(mediaID: $mediaID, note: $note, time: $time, \
     ytID: $ytID) { _id bookmarks { time note } artwork description } }";

pub const REMOVE_BOOKMARK: &str = "mutation removeBookmark($mediaID: ID!, $time: Float!) { \
     removeBookmark(mediaID: $mediaID, time: $time) { _id bookmarks { time note } } }";

pub const UPDATE_BOOKMARK: &str = "mutation updateBookmark($mediaID: ID!, $time: Float!, \
     $note: String!) { updateBookmark(mediaID: $mediaID, time: $time, note: $note) { _id \
     bookmarks { time note } } }";

pub const UPDATE_MEDIA: &str = "mutation updateMedia($mediaID: [ID]!, \
     $updates: [MediaUpdateInput]!) { updateMedia(mediaID: $mediaID, updates: $updates) { \
     _id name mediaType tags parents { parent { _id mediaType name } order } rating \
     metadata { name value } bookmarks { time note } artwork description } }";

pub const ADD_PLAYLIST: &str = concat!(
    "mutation addPlaylist($name: String!, $type: Int!, $smart: Boolean, \
     $smartQuery: [SmartQueryInput]) { addPlaylist(name: $name, type: $type, smart: $smart, \
     smartQuery: $smartQuery) { _id name mediaType smart ",
    smart_fields!(),
    " tags parents { parent { _id mediaType name } order } rating metadata { name value } } }"
);

pub const UPDATE_PLAYLIST_RULES: &str = concat!(
    "mutation updatePlaylistRules($mediaID: ID!, $smart: Boolean!, \
     $smartQuery: [SmartQueryInput]) { updatePlaylistRules(mediaID: $mediaID, smart: $smart, \
     smartQuery: $smartQuery) { _id name mediaType smart ",
    smart_fields!(),
    " tags parents { parent { _id mediaType name } order } rating metadata { name value } } }"
);

pub const ADD_TO_COLLECTION: &str = "mutation addToCollection($mediaID: [ID]!, \
     $collectionID: ID!, $position: Int!) { addToCollection(mediaID: $mediaID, \
     collectionID: $collectionID, position: $position) { _id \
     parents { parent { _id name } order } } }";

pub const DELETE_COLLECTION: &str = "mutation deleteCollection($mediaID: [ID]!, \
     $collectionID: ID!) { deleteCollection(mediaID: $mediaID, collectionID: $collectionID) { \
     _id parents { parent { _id name } order } } }";

pub const ADD_MEDIA: &str = concat!(
    "mutation addMedia($media: [MediaInput!]!, $testRun: Boolean) { \
     addMedia(media: $media, testRun: $testRun) { ",
    "_id name mediaType tags parents { parent { _id mediaType name } order } rating \
     metadata { name value } bookmarks { time note } artwork description",
    " } }"
);

pub const DELETE_MEDIA: &str = "mutation deleteMedia($mediaID: [ID]!, $deleteChildren: Boolean) { \
     deleteMedia(mediaID: $mediaID, deleteChildren: $deleteChildren) { _id } }";

pub const GET_DELETED_MEDIA: &str = concat!(
    "query getDeletedMedia { getDeletedMedia { ",
    media_fields!(),
    " } }"
);

pub const RESTORE_MEDIA: &str =
    "mutation restoreMedia($mediaID: [ID]!) { restoreMedia(mediaID: $mediaID) { _id } }";

pub const EMPTY_TRASH: &str = "mutation emptyTrash { emptyTrash }";

pub const GET_USERS: &str = "query getUsers { getUsers { _id username } }";

pub const SET_PERMISSIONS: &str = "mutation setPermissionsMutation($principleID: ID!, \
     $mediaID: [ID]!, $recursive: Boolean!, $roles: [Int]!) { \
     setPermissions(principleID: $principleID, mediaID: $mediaID, recursive: $recursive, \
     roles: $roles) { _id name mediaType tags parents { parent { _id mediaType name } order } \
     rating metadata { name value } bookmarks { time note } } }";

/// Every mutation that may be replayed from the offline queue, keyed by name. A mutation
/// missing from this map can never be queued.
pub fn offline_mutation(op: &str) -> Option<&'static str> {
    Some(match op {
        "addBookmark" => ADD_BOOKMARK,
        "removeBookmark" => REMOVE_BOOKMARK,
        "updateBookmark" => UPDATE_BOOKMARK,
        "changeRating" => CHANGE_RATING,
        "deleteMedia" => DELETE_MEDIA,
        "reorderPlaylist" => REORDER_PLAYLIST,
        "reorderPlaylistItems" => REORDER_PLAYLIST_ITEMS,
        "addToCollection" => ADD_TO_COLLECTION,
        "deleteCollection" => DELETE_COLLECTION,
        "updateMedia" => UPDATE_MEDIA,
        "addPlay" => ADD_PLAY,
        "setPermissions" => SET_PERMISSIONS,
        "addPlaylist" => ADD_PLAYLIST,
        "updatePlaylistRules" => UPDATE_PLAYLIST_RULES,
        _ => return None,
    })
}

/// How each queued mutation is named to the user — in the toast when it fails, and in the
/// failed-changes view.
pub fn mutation_label(op: &str) -> &'static str {
    match op {
        "addBookmark" => "Add note",
        "removeBookmark" => "Remove note",
        "updateBookmark" => "Edit note",
        "changeRating" => "Change rating",
        "deleteMedia" => "Delete",
        "reorderPlaylist" | "reorderPlaylistItems" => "Reorder",
        "addToCollection" => "Add to collection",
        "deleteCollection" => "Remove from collection",
        "updateMedia" => "Edit info",
        "addPlay" => "Play count",
        "setPermissions" => "Permissions",
        "addPlaylist" => "Create playlist",
        "updatePlaylistRules" => "Playlist rules",
        _ => "Change",
    }
}
