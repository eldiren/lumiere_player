//! Data contracts shared with the API. These mirror `frontend/src/interfaces/` and
//! `api/src/lib/server/util/media.ts` and have to stay aligned with them by hand.

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::{Map, Value};

/// `MediaType` enum from `api/src/lib/server/util/media.ts`.
pub mod media_type {
    pub const AUDIO_TRACK: i32 = 0;
    pub const VIDEO_TRACK: i32 = 1;
    pub const PLAYLIST: i32 = 2;
    pub const ALBUM: i32 = 3;
    pub const COLLECTION: i32 = 4;
    pub const YOUTUBE: i32 = 5;
}

/// `MediaUpdateType`.
pub mod update_type {
    pub const ADD: i32 = 0;
    pub const EDIT: i32 = 1;
    pub const DELETE: i32 = 2;
}

/// `CollectionPositionType`.
pub mod position_type {
    pub const FRONT: i32 = 0;
}

/// `Role` from `User.ts`.
pub mod role {
    pub const ADMIN: i32 = 0;
    pub const READ: i32 = 1;
    pub const EDIT: i32 = 2;
}

pub const ID_LIBRARY: &str = "000000000000000000000001";
pub const ID_ALBUMS: &str = "000000000000000000000002";
pub const ID_QUICK_PLAY: &str = "000000000000000000000003";
pub const ID_TRASH: &str = "000000000000000000000004";

// The API sends `null` for unset optional fields; treat that the same as absent.
fn null_default<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
    D: Deserializer<'de>,
    T: Default + Deserialize<'de>,
{
    Ok(Option::<T>::deserialize(deserializer)?.unwrap_or_default())
}

// Lists come back as `[String | null]` from the API.
fn string_list<'de, D>(deserializer: D) -> Result<Vec<String>, D::Error>
where
    D: Deserializer<'de>,
{
    Ok(Option::<Vec<Option<String>>>::deserialize(deserializer)?
        .unwrap_or_default()
        .into_iter()
        .flatten()
        .collect())
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct ParentRef {
    #[serde(rename = "_id", default, deserialize_with = "null_default")]
    pub id: String,
    #[serde(rename = "mediaType", default, deserialize_with = "null_default")]
    pub media_type: i32,
    #[serde(default, deserialize_with = "null_default")]
    pub name: String,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Parent {
    #[serde(default, deserialize_with = "null_default")]
    pub parent: ParentRef,
    #[serde(default, deserialize_with = "null_default")]
    pub order: String,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct MetaEntry {
    #[serde(default, deserialize_with = "null_default")]
    pub name: String,
    #[serde(default)]
    pub value: Value,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Bookmark {
    #[serde(default, deserialize_with = "null_default")]
    pub note: String,
    #[serde(default, deserialize_with = "null_default")]
    pub time: f64,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct SmartCriteria {
    #[serde(default, deserialize_with = "null_default")]
    pub op: String,
    #[serde(default)]
    pub value: Value,
}

/// A single smart-playlist rule. `operation` is "match" | "sort" | "limit".
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct SmartRule {
    #[serde(default, deserialize_with = "null_default")]
    pub operation: String,
    #[serde(default, deserialize_with = "null_default")]
    pub field: String,
    #[serde(default, deserialize_with = "null_default")]
    pub criteria: SmartCriteria,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Media {
    #[serde(rename = "_id", default, deserialize_with = "null_default")]
    pub id: String,
    #[serde(rename = "mediaType", default, deserialize_with = "null_default")]
    pub media_type: i32,
    #[serde(default, deserialize_with = "null_default")]
    pub parents: Vec<Parent>,
    #[serde(default, deserialize_with = "null_default")]
    pub rating: f64,
    #[serde(default, deserialize_with = "null_default")]
    pub name: String,
    #[serde(default, deserialize_with = "string_list")]
    pub tags: Vec<String>,
    #[serde(default, deserialize_with = "null_default")]
    pub metadata: Vec<MetaEntry>,
    #[serde(default, deserialize_with = "null_default")]
    pub bookmarks: Vec<Bookmark>,
    #[serde(default, deserialize_with = "null_default")]
    pub smart: bool,
    #[serde(rename = "smartQuery", default, deserialize_with = "null_default")]
    pub smart_query: Vec<SmartRule>,
    #[serde(default, deserialize_with = "string_list")]
    pub artwork: Vec<String>,
    #[serde(default, deserialize_with = "null_default")]
    pub description: String,
    #[serde(rename = "localLocation", default, deserialize_with = "null_default")]
    pub local_location: String,
}

impl Media {
    /// Flagged `adult: true` in its metadata.
    pub fn is_adult(&self) -> bool {
        self.meta("adult").and_then(Value::as_bool).unwrap_or(false)
    }

    pub fn meta(&self, name: &str) -> Option<&Value> {
        self.metadata
            .iter()
            .find(|m| m.name == name)
            .map(|m| &m.value)
    }

    pub fn meta_str(&self, name: &str) -> String {
        match self.meta(name) {
            Some(Value::String(s)) => s.clone(),
            Some(Value::Null) | None => String::new(),
            Some(other) => other.to_string(),
        }
    }

    pub fn meta_i64(&self, name: &str) -> Option<i64> {
        match self.meta(name)? {
            Value::Number(n) => n.as_i64().or_else(|| n.as_f64().map(|f| f as i64)),
            Value::String(s) => s.parse().ok(),
            _ => None,
        }
    }

    pub fn set_meta(&mut self, name: &str, value: Value) {
        match self.metadata.iter_mut().find(|m| m.name == name) {
            Some(entry) => entry.value = value,
            None => self.metadata.push(MetaEntry {
                name: name.to_string(),
                value,
            }),
        }
    }

    pub fn is_container(&self) -> bool {
        matches!(
            self.media_type,
            media_type::ALBUM | media_type::PLAYLIST | media_type::COLLECTION
        )
    }

    /// `{ ...self, ...patch }`: only the keys present in `patch` are replaced, which is what
    /// keeps a partial mutation response from wiping fields it did not ask for.
    pub fn merged(&self, patch: &Value) -> Media {
        let Value::Object(patch) = patch else {
            return self.clone();
        };

        let mut base = match serde_json::to_value(self) {
            Ok(Value::Object(map)) => map,
            _ => Map::new(),
        };

        for (key, value) in patch {
            base.insert(key.clone(), value.clone());
        }

        serde_json::from_value(Value::Object(base)).unwrap_or_else(|_| self.clone())
    }

    pub fn from_value(value: &Value) -> Option<Media> {
        let media: Media = serde_json::from_value(value.clone()).ok()?;
        (!media.id.is_empty()).then_some(media)
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct User {
    #[serde(rename = "_id", default, deserialize_with = "null_default")]
    pub id: String,
    #[serde(default, deserialize_with = "null_default")]
    pub email: String,
    #[serde(default, deserialize_with = "null_default")]
    pub username: String,
    #[serde(default, deserialize_with = "null_default")]
    pub profileimg: String,
    #[serde(rename = "isAdmin", default, deserialize_with = "null_default")]
    pub is_admin: bool,
}

/// The playlist a list screen shows. `offset_id` marks an item to reveal ("Show in Collection").
#[derive(Clone, Debug, Default, PartialEq)]
pub struct PlaylistClient {
    pub id: String,
    pub name: String,
    pub media_type: i32,
    pub offset_id: String,
}

impl PlaylistClient {
    pub fn new(id: &str, name: &str, media_type: i32) -> Self {
        Self {
            id: id.to_string(),
            name: name.to_string(),
            media_type,
            offset_id: String::new(),
        }
    }

    /// `PlaylistInput` for the API.
    pub fn input(&self) -> Value {
        serde_json::json!({ "id": self.id, "name": self.name, "mediaType": self.media_type })
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct LocalPlaylist {
    #[serde(rename = "_id")]
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub items: Vec<String>,
}

/// One entry in the offline mutation queue. `op` is the registry key of the mutation to
/// replay (see `gql::offline_mutation`) rather than the document itself, so an entry stays
/// valid across releases that edit the document.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct MutationItem {
    #[serde(rename = "_id")]
    pub id: String,
    #[serde(default)]
    pub op: String,
    #[serde(default)]
    pub vars: Value,
    #[serde(rename = "createdAt", default)]
    pub created_at: String,
    #[serde(default)]
    pub attempts: u32,
    #[serde(rename = "lastError", default)]
    pub last_error: String,
    /// Set once the server has rejected the entry enough times to give up on it. A parked
    /// entry is skipped by the replay loop and surfaced in the failed-changes view.
    #[serde(default)]
    pub failed: bool,
    #[serde(rename = "failedAt", default)]
    pub failed_at: String,
    /// Insertion counter — the order the user made the changes in.
    #[serde(default)]
    pub seq: u64,
}

#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
pub struct RecommendationItem {
    #[serde(default, deserialize_with = "null_default")]
    pub media: Media,
    #[serde(rename = "inLibrary", default, deserialize_with = "null_default")]
    pub in_library: bool,
    #[serde(default, deserialize_with = "null_default")]
    pub source: String,
}

#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
pub struct Recommendations {
    #[serde(default, deserialize_with = "null_default")]
    pub albums: Vec<RecommendationItem>,
    #[serde(default, deserialize_with = "null_default")]
    pub artists: Vec<RecommendationItem>,
    #[serde(default, deserialize_with = "null_default")]
    pub songs: Vec<RecommendationItem>,
}

#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
pub struct ArtworkCandidate {
    #[serde(default, deserialize_with = "null_default")]
    pub url: String,
    #[serde(default, deserialize_with = "null_default")]
    pub thumbnail: String,
    #[serde(default, deserialize_with = "null_default")]
    pub source: String,
    #[serde(default, deserialize_with = "null_default")]
    pub title: String,
    #[serde(default, deserialize_with = "null_default")]
    pub artist: String,
    #[serde(default, deserialize_with = "null_default")]
    pub size: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TransferKind {
    Download,
    Upload,
}

/// What an upload should do once the file is in the bucket.
#[derive(Clone, Debug, PartialEq)]
pub enum TransferFollowUp {
    None,
    Artwork {
        media_ids: Vec<String>,
        art_list: Vec<String>,
    },
    Subtitle {
        media_ids: Vec<String>,
        subtitle: String,
    },
}

/// An upload or download shown in the notifications drawer (`NavNotification`).
#[derive(Clone, Debug, PartialEq)]
pub struct Transfer {
    pub id: String,
    pub url: String,
    /// Local file to upload.
    pub file: Option<std::path::PathBuf>,
    pub note: String,
    pub kind: TransferKind,
    /// Media a download belongs to.
    pub media_id: String,
    pub follow_up: TransferFollowUp,
    pub completed: bool,
    pub failed: bool,
    pub total: u64,
    pub loaded: u64,
}

/// Remote-play protocol spoken with the mobile app over the LAN WebSocket.
#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "type")]
pub enum RemoteCommand {
    #[serde(rename = "playMedia")]
    PlayMedia {
        #[serde(rename = "mediaID")]
        media_id: String,
    },
    #[serde(rename = "playPause")]
    PlayPause,
    /// The discrete forms the system media keys send.
    #[serde(rename = "play")]
    Play,
    #[serde(rename = "pause")]
    Pause,
    #[serde(rename = "next")]
    Next,
    #[serde(rename = "prev")]
    Prev,
    #[serde(rename = "seek")]
    Seek { time: f64 },
    #[serde(rename = "setVolume")]
    SetVolume { value: f64 },
    #[serde(rename = "getStatus")]
    GetStatus,
}
