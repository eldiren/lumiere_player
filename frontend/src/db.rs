//! The local mirror of the library — what LokiJS + IndexedDB were in the web client. The
//! UI only ever reads from here; GraphQL responses are folded in as they arrive, so the app
//! keeps working from the last known state when the API is unreachable.

use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::model::{
    ID_ALBUMS, ID_LIBRARY, ID_QUICK_PLAY, ID_TRASH, LocalPlaylist, Media, MutationItem, User,
};
use crate::settings::data_dir;

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Db {
    pub media: HashMap<String, Media>,
    /// Files opened straight from disk, never sent to the server.
    pub local: HashMap<String, Media>,
    pub users: Vec<User>,
    pub playlists: HashMap<String, LocalPlaylist>,
    pub mutations: Vec<MutationItem>,
    next_seq: u64,
    #[serde(skip)]
    dirty: bool,
}

fn builtin_playlists() -> [LocalPlaylist; 4] {
    [
        (ID_LIBRARY, "Library"),
        (ID_ALBUMS, "Albums"),
        (ID_QUICK_PLAY, "Quick Play"),
        (ID_TRASH, "Recently Deleted"),
    ]
    .map(|(id, name)| LocalPlaylist {
        id: id.to_string(),
        name: name.to_string(),
        items: Vec::new(),
    })
}

impl Db {
    fn path() -> PathBuf {
        data_dir().join("db.json")
    }

    pub fn load() -> Self {
        let mut db: Db = fs::read(Self::path())
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();

        for playlist in builtin_playlists() {
            db.playlists.entry(playlist.id.clone()).or_insert(playlist);
        }

        db
    }

    pub fn mark_dirty(&mut self) {
        self.dirty = true;
    }

    /// Serialise for the autosave. Returns `None` when nothing changed since the last save.
    pub fn snapshot(&mut self) -> Option<Vec<u8>> {
        if !self.dirty {
            return None;
        }

        self.dirty = false;
        serde_json::to_vec(self).ok()
    }

    pub fn write(bytes: &[u8]) {
        let path = Self::path();
        let partial = path.with_extension("tmp");

        if fs::write(&partial, bytes).is_ok() {
            let _ = fs::rename(&partial, &path);
        }
    }

    /// Force the write now. Used for queued mutations, which must survive the user closing
    /// the app immediately after making the change.
    pub fn save_now(&mut self) {
        self.dirty = true;

        if let Some(bytes) = self.snapshot() {
            Self::write(&bytes);
        }
    }

    pub fn reset(&mut self) {
        self.media.clear();
        self.local.clear();
        self.users.clear();
        self.playlists.clear();

        for playlist in builtin_playlists() {
            self.playlists.insert(playlist.id.clone(), playlist);
        }

        self.dirty = true;
    }

    pub fn get(&self, id: &str) -> Option<&Media> {
        self.media.get(id)
    }

    /// Insert a full document, or merge it over the one already held.
    pub fn upsert(&mut self, value: &Value) -> Option<Media> {
        let id = value.get("_id")?.as_str()?.to_string();

        let media = match self.media.get(&id) {
            Some(existing) => existing.merged(value),
            None => Media::from_value(value)?,
        };

        self.media.insert(id, media.clone());
        self.dirty = true;

        Some(media)
    }

    /// Merge a partial document, but only when the item is already mirrored.
    pub fn merge_existing(&mut self, value: &Value) -> Option<Media> {
        let id = value.get("_id")?.as_str()?;

        self.media.contains_key(id).then(|| self.upsert(value))?
    }

    pub fn put(&mut self, media: Media) {
        self.media.insert(media.id.clone(), media);
        self.dirty = true;
    }

    pub fn remove(&mut self, id: &str) -> Option<Media> {
        self.dirty = true;
        self.media.remove(id)
    }

    pub fn playlist(&self, id: &str) -> Option<&LocalPlaylist> {
        self.playlists.get(id)
    }

    pub fn playlist_mut(&mut self, id: &str, name: &str) -> &mut LocalPlaylist {
        self.dirty = true;

        self.playlists
            .entry(id.to_string())
            .or_insert_with(|| LocalPlaylist {
                id: id.to_string(),
                name: name.to_string(),
                items: Vec::new(),
            })
    }

    pub fn is_in_playlist(&self, playlist_id: &str, media_id: &str) -> bool {
        self.playlists
            .get(playlist_id)
            .is_some_and(|p| p.items.iter().any(|id| id == media_id))
    }

    /// A playlist's items resolved against the mirror, de-duplicated, in list order.
    pub fn resolve(&self, playlist_id: &str) -> Vec<String> {
        let Some(playlist) = self.playlists.get(playlist_id) else {
            return Vec::new();
        };

        let mut seen = std::collections::HashSet::new();

        playlist
            .items
            .iter()
            .filter(|id| self.media.contains_key(*id) && seen.insert((*id).clone()))
            .cloned()
            .collect()
    }

    pub fn queue_mutation(&mut self, id: String, op: &str, vars: Value, created_at: String) {
        self.next_seq += 1;

        self.mutations.push(MutationItem {
            id,
            op: op.to_string(),
            vars,
            created_at,
            seq: self.next_seq,
            ..Default::default()
        });

        self.save_now();
    }

    /// Break any queued `updateMedia` naming more than `chunk` items into several entries
    /// of at most `chunk`, in place and in order. One entry for a whole album is a single
    /// request the server cannot finish inside the client timeout, so it would fail the same
    /// way on every replay; pieces each fit, and each one that lands stays landed. The pieces
    /// share the original's `seq` — the replay's sort is stable, so they keep their order.
    /// Returns whether anything was split.
    /// Split queued entries naming more items than `chunk_for(op)` allows into pieces of that
    /// size, kept in place in the queue. Ops with no limit are left alone.
    pub fn split_large_mutations(&mut self, chunk_for: impl Fn(&str) -> Option<usize>) -> bool {
        let limit = |m: &MutationItem| chunk_for(&m.op);
        let oversized = |m: &MutationItem| {
            limit(m).is_some_and(|chunk| {
                m.vars["mediaID"]
                    .as_array()
                    .is_some_and(|ids| ids.len() > chunk)
            })
        };

        if !self.mutations.iter().any(oversized) {
            return false;
        }

        let mut out = Vec::with_capacity(self.mutations.len());

        for entry in std::mem::take(&mut self.mutations) {
            if !oversized(&entry) {
                out.push(entry);
                continue;
            }

            let ids = entry.vars["mediaID"]
                .as_array()
                .cloned()
                .unwrap_or_default();

            let chunk = limit(&entry).expect("oversized entries have a limit");

            for (index, piece) in ids.chunks(chunk).enumerate() {
                let mut vars = entry.vars.clone();
                vars["mediaID"] = Value::Array(piece.to_vec());

                out.push(MutationItem {
                    id: format!("{}-{index}", entry.id),
                    vars,
                    ..entry.clone()
                });
            }
        }

        self.mutations = out;
        self.save_now();

        true
    }

    pub fn pending_count(&self) -> usize {
        self.mutations.iter().filter(|m| !m.failed).count()
    }

    /// Parked mutations, most recently failed first.
    pub fn failed_mutations(&self) -> Vec<MutationItem> {
        let mut failed: Vec<_> = self
            .mutations
            .iter()
            .filter(|m| m.failed)
            .cloned()
            .collect();
        failed.sort_by(|a, b| b.failed_at.cmp(&a.failed_at));
        failed
    }
}
