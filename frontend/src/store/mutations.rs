//! Mutations and the offline queue. Every mutation writes to the local mirror first so the
//! change shows immediately, then goes to the API; one that cannot be delivered is parked in
//! the queue and replayed when the API is reachable again.

use std::time::Duration;

use gpui_kit::{AppContext as _, Context};
use serde_json::{Value, json};

use super::{Store, ToastKind};
use crate::api::ApiError;
use crate::gql;
use crate::model::{
    Bookmark, ID_QUICK_PLAY, Media, MetaEntry, MutationItem, Parent, ParentRef, PlaylistClient,
    SmartRule, position_type, update_type,
};
use crate::util::{new_id, now_iso, plural};

// A queued mutation the server keeps rejecting is poison: it can never succeed, and retrying
// it forever would keep the queue permanently dirty. Attempts are only spent when a server
// actually answered, so a long offline stretch costs nothing; combined with the backoff
// below this gives a real outage or a mid-deploy 502 a bit over an hour to come good before
// the change is parked.
const MAX_MUTATION_ATTEMPTS: u32 = 5;

// Retry cadence for a queue held up by a server that is reachable but failing. Escalates so
// a persistently broken gateway is not hammered every half minute for the whole session.
pub(super) const RETRY_MIN_DELAY: Duration = Duration::from_secs(30);
const RETRY_MAX_DELAY: Duration = Duration::from_secs(30 * 60);

// Most items one `updateMedia` request names. Every changed track is moved, downloaded,
// re-tagged and re-uploaded on the server, so an edit across a whole album sent as one
// request outlasts the request timeout — and its retry fails identically. Pieces of this
// size each finish comfortably and are queued and retried independently.
pub(super) const UPDATE_CHUNK: usize = 20;

// Most items one `addToCollection` / `deleteCollection` request names. Those are only
// database writes, so the pieces can be far larger than an edit's, but a selection of
// thousands sent whole could still outlast the request timeout — and, like an oversized
// edit, its retry would fail the same way until it was parked in Failed changes.
pub(super) const COLLECTION_CHUNK: usize = 200;

/// How many items one queued request of `op` may name, for the ops that are split up.
fn chunk_for(op: &str) -> Option<usize> {
    match op {
        "updateMedia" => Some(UPDATE_CHUNK),
        "addToCollection" | "deleteCollection" => Some(COLLECTION_CHUNK),
        _ => None,
    }
}

// Metadata names that are either first-class fields or owned by the server.
const RESERVED_META: [&str; 10] = [
    "name",
    "tags",
    "description",
    "artwork",
    "location",
    "playDate",
    "playCount",
    "size",
    "totalTime",
    "kind",
];

/// Numeric strings become numbers and recognisable dates stay strings the server parses —
/// the same coercion the web client applied to edited metadata.
fn parse_meta_value(value: &Value) -> Value {
    let Value::String(text) = value else {
        return value.clone();
    };

    if text.is_empty() {
        return value.clone();
    }

    match text.trim().parse::<f64>() {
        Ok(number) if number.is_finite() => json!(number as i64),
        _ => value.clone(),
    }
}

/// Running totals for a bulk edit sent in chunks, reported once at the end.
#[derive(Default, Clone, Copy)]
struct UpdateProgress {
    updated: usize,
    failed: usize,
}

impl Store {
    // ------------------------------------------------------------ the queue

    /// Park a mutation until the app is back online. Only ever called for failures worth
    /// retrying — an application error would fail the same way on every replay.
    fn queue_mutation(&mut self, op: &'static str, vars: Value, cx: &mut Context<Self>) {
        self.db.queue_mutation(new_id(), op, vars, now_iso());

        if self.online {
            self.schedule_retry(cx);
        }

        cx.notify();
    }

    /// Handle a failed mutation: queue it if it can be retried, otherwise surface it.
    fn handle_mutation_error(
        &mut self,
        err: ApiError,
        op: &'static str,
        vars: Value,
        cx: &mut Context<Self>,
    ) {
        // Both are "try again later": no connection, or a session that needs renewing.
        if err.is_network() || err.is_auth() {
            self.queue_mutation(op, vars, cx);
            return;
        }

        eprintln!("{op} failed: {}", err.message());
        self.toast(
            ToastKind::Error,
            format!("{} failed", gql::mutation_label(op)),
            cx,
        );
    }

    /// Send a queueable mutation; `apply` folds a successful response into the mirror.
    fn mutate(
        &mut self,
        op: &'static str,
        vars: Value,
        cx: &mut Context<Self>,
        apply: impl FnOnce(&mut Self, &Value, &mut Context<Self>) + 'static,
    ) {
        let query = gql::offline_mutation(op).expect("only queueable mutations go through here");
        let queued_vars = vars.clone();

        self.request(query, vars, cx, move |this, result, cx| match result {
            Ok(data) => apply(this, &data, cx),
            Err(err) => this.handle_mutation_error(err, op, queued_vars, cx),
        });
    }

    pub fn pending_mutations(&self) -> usize {
        self.db.pending_count()
    }

    pub fn failed_mutations(&self) -> Vec<MutationItem> {
        self.db.failed_mutations()
    }

    /// A one-line description of what a queued change was going to do. Every queued
    /// mutation carries its target in `vars.mediaID`, so the names come out of the mirror.
    pub fn describe_mutation(&self, mutation: &MutationItem) -> String {
        let ids: Vec<&str> = match &mutation.vars["mediaID"] {
            Value::Array(ids) => ids.iter().filter_map(|id| id.as_str()).collect(),
            Value::String(id) => vec![id.as_str()],
            _ => Vec::new(),
        };

        if ids.is_empty() {
            return mutation.vars["name"].as_str().unwrap_or("").to_string();
        }

        let names: Vec<String> = ids
            .iter()
            .map(|id| {
                self.db
                    .get(id)
                    .map(|m| m.name.clone())
                    .unwrap_or_else(|| "Unknown item".to_string())
            })
            .collect();

        if names.len() > 2 {
            format!("{} +{} more", names[..2].join(", "), names.len() - 2)
        } else {
            names.join(", ")
        }
    }

    pub fn mutation_error(mutation: &MutationItem) -> String {
        if mutation.last_error.is_empty() {
            "Unknown error".to_string()
        } else {
            mutation.last_error.clone()
        }
    }

    /// Put a parked change back in the queue and try it straight away.
    pub fn retry_failed_mutation(&mut self, id: &str, cx: &mut Context<Self>) {
        let Some(entry) = self.db.mutations.iter_mut().find(|m| m.id == id) else {
            return;
        };

        entry.failed = false;
        entry.attempts = 0;

        self.db.save_now();
        self.reset_retry_delay();
        self.send_offline_mutations(cx);
        cx.notify();
    }

    pub fn retry_all_failed(&mut self, cx: &mut Context<Self>) {
        let mut any = false;

        for entry in self.db.mutations.iter_mut().filter(|m| m.failed) {
            entry.failed = false;
            entry.attempts = 0;
            any = true;
        }

        if !any {
            return;
        }

        self.db.save_now();
        self.reset_retry_delay();
        self.send_offline_mutations(cx);
        cx.notify();
    }

    /// Throw a parked change away. The mirror keeps whatever the optimistic write put there,
    /// so the item is left showing an edit the server never took until it is refetched.
    pub fn discard_failed_mutation(&mut self, id: &str, cx: &mut Context<Self>) {
        self.db.mutations.retain(|m| m.id != id);
        self.db.save_now();
        cx.notify();
    }

    pub fn discard_all_failed(&mut self, cx: &mut Context<Self>) {
        self.db.mutations.retain(|m| !m.failed);
        self.db.save_now();
        cx.notify();
    }

    /// Try the queue again later. Needed for failures that are retryable but *not* offline —
    /// a 502 while the API is up, say — because those never produce a reconnect to ride back
    /// in on. The delay escalates on each consecutive scheduling.
    fn schedule_retry(&mut self, cx: &mut Context<Self>) {
        if self.retry_task.is_some() {
            return;
        }

        let delay = self.retry_delay;
        self.retry_delay = (delay * 4).min(RETRY_MAX_DELAY);

        self.retry_task = Some(cx.spawn(async move |this, cx| {
            cx.background_executor().timer(delay).await;

            this.update(cx, |this, cx| {
                this.retry_task = None;
                this.send_offline_mutations(cx);
            })
            .ok();
        }));
    }

    /// Back to a prompt retry — the server is evidently answering again.
    pub(super) fn reset_retry_delay(&mut self) {
        self.retry_delay = RETRY_MIN_DELAY;
    }

    /// Replay everything queued while offline, oldest first.
    ///
    /// Order matters — an add followed by an edit of the same bookmark only makes sense in
    /// the order the user made them — so entries go one at a time in insertion order. A
    /// network failure stops the run and leaves the rest of the queue intact for the next
    /// reconnect; an application failure only costs that one entry an attempt, so a single
    /// bad mutation can never block the ones queued behind it.
    pub fn send_offline_mutations(&mut self, cx: &mut Context<Self>) {
        if self.flushing || !self.online || self.user.id.is_empty() {
            return;
        }

        // Entries queued by an older build (or before chunking) may name a whole album, or
        // a whole selection added to a collection.
        self.db.split_large_mutations(chunk_for);

        // Parked entries are left out — they are the user's to retry or discard by hand.
        let mut pending: Vec<MutationItem> = self
            .db
            .mutations
            .iter()
            .filter(|m| !m.failed)
            .cloned()
            .collect();

        if pending.is_empty() {
            return;
        }

        pending.sort_by_key(|m| m.seq);

        self.flushing = true;
        self.syncing_mutations = true;
        cx.notify();

        let api = self.api.clone();
        let base = self.settings.api_url.clone();

        let replay = cx.background_spawn(async move {
            let mut outcomes: Vec<(String, Option<Result<Value, ApiError>>)> = Vec::new();

            for mutation in pending {
                // An entry naming a mutation this build no longer has cannot be replayed by
                // anything but a downgrade, so it is parked rather than replayed or deleted.
                let Some(query) = gql::offline_mutation(&mutation.op) else {
                    outcomes.push((mutation.id, None));
                    continue;
                };

                let result = api.graphql(&base, query, mutation.vars);

                // Nothing answered, or the session is gone: nothing behind this entry can
                // get through either, so keep the whole queue for the next reconnect or
                // sign-in. Deliberately does not count an attempt.
                let stop = matches!(&result, Err(e) if e.is_unreachable() || e.is_auth());
                outcomes.push((mutation.id, Some(result)));

                if stop {
                    break;
                }
            }

            outcomes
        });

        cx.spawn(async move |this, cx| {
            let outcomes = replay.await;

            this.update(cx, |this, cx| {
                let mut sent = 0usize;
                let mut parked = 0usize;

                for (id, outcome) in outcomes {
                    match outcome {
                        None => {
                            this.park_mutation(&id, None, "This app version can no longer send it");
                            parked += 1;
                        }
                        Some(Ok(data)) => {
                            this.set_online(true, cx);
                            this.reconcile_media(&data, cx);
                            this.db.mutations.retain(|m| m.id != id);
                            sent += 1;
                        }
                        Some(Err(err)) if err.is_unreachable() || err.is_auth() => {
                            this.note_result(&Err(err), cx);
                        }
                        // Everything else means a server answered and turned this one
                        // request down — a 502 from a gateway, an older API that chokes on a
                        // mutation this client sent, or a plain application error. Count
                        // the attempt against this entry and carry on to the others.
                        Some(Err(err)) => {
                            this.set_online(true, cx);

                            let attempts = this
                                .db
                                .mutations
                                .iter()
                                .find(|m| m.id == id)
                                .map(|m| m.attempts + 1)
                                .unwrap_or(1);

                            if attempts >= MAX_MUTATION_ATTEMPTS {
                                this.park_mutation(&id, Some(attempts), &err.message());
                                parked += 1;
                            } else if let Some(entry) =
                                this.db.mutations.iter_mut().find(|m| m.id == id)
                            {
                                entry.attempts = attempts;
                                entry.last_error = err.message();
                            }
                        }
                    }
                }

                this.db.save_now();
                this.flushing = false;
                this.syncing_mutations = false;

                // Something got through, so the server is answering.
                if sent > 0 {
                    this.reset_retry_delay();
                }

                // Anything still queued while the app believes it is online failed for a
                // reason that may clear on its own; come back for it.
                if this.pending_mutations() > 0 && this.online {
                    this.schedule_retry(cx);
                }

                if sent > 0 {
                    this.toast(
                        ToastKind::Success,
                        format!("Synced {sent} offline change{}", plural(sent)),
                        cx,
                    );
                }

                if parked > 0 {
                    this.toast(
                        ToastKind::Error,
                        format!(
                            "{parked} change{} couldn't be saved — open Failed changes to review",
                            plural(parked)
                        ),
                        cx,
                    );
                }

                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn park_mutation(&mut self, id: &str, attempts: Option<u32>, error: &str) {
        if let Some(entry) = self.db.mutations.iter_mut().find(|m| m.id == id) {
            entry.failed = true;
            entry.failed_at = now_iso();
            entry.last_error = error.to_string();

            if let Some(attempts) = attempts {
                entry.attempts = attempts;
            }
        }
    }

    /// Fold a mutation response back into the mirror. Every media mutation returns either a
    /// Media or a list of them, so the shape is walked generically — that keeps the queue
    /// replay honest without needing a per-mutation reconciler.
    fn reconcile_media(&mut self, data: &Value, cx: &mut Context<Self>) {
        let Value::Object(map) = data else { return };

        for value in map.values() {
            match value {
                Value::Array(docs) => {
                    for doc in docs {
                        self.merge_existing_media(doc, cx);
                    }
                }
                doc => self.merge_existing_media(doc, cx),
            }
        }
    }

    // -------------------------------------------------------------- mutations

    /// Move `media_ids` (in the order given) so they sit together right before, or right
    /// after, `target_id` in a plain playlist or collection. The server gives the whole block
    /// fresh keys in one gap, so it lands atomically even when replayed from the queue.
    pub fn reorder_playlist(
        &mut self,
        playlist: &PlaylistClient,
        media_ids: &[String],
        target_id: &str,
        after: bool,
        cx: &mut Context<Self>,
    ) {
        if media_ids.is_empty() || media_ids.iter().any(|id| id == target_id) {
            return;
        }

        // The drop target's key in this playlist anchors the block on the server.
        let Some(destination_order) = self.db.get(target_id).and_then(|target| {
            target
                .parents
                .iter()
                .find(|p| p.parent.id == playlist.id)
                .map(|p| p.order.clone())
        }) else {
            return;
        };

        let list = self.db.playlist_mut(&playlist.id, &playlist.name);
        move_block(&mut list.items, media_ids, target_id, after);

        let resolved = self.db.resolve(&playlist.id);
        let serial = self.screen().serial;

        if let Some(screen) = self.screen_by_serial(serial) {
            screen.ids = resolved;
            screen.fetching = false;
        }

        cx.notify();

        self.mutate(
            "reorderPlaylistItems",
            json!({
                "playlist": playlist.input(),
                "mediaID": media_ids,
                "destinationOrder": destination_order,
                "after": after
            }),
            cx,
            |this, data, cx| {
                if let Value::Array(docs) = &data["reorderPlaylistItems"] {
                    for doc in docs {
                        this.merge_existing_media(doc, cx);
                    }
                }
            },
        );
    }

    /// Quick Play only exists on this device, so reordering it never reaches the API.
    pub fn reorder_quick_play(
        &mut self,
        media_ids: &[String],
        target_id: &str,
        after: bool,
        cx: &mut Context<Self>,
    ) {
        let list = self.db.playlist_mut(ID_QUICK_PLAY, "Quick Play");
        move_block(&mut list.items, media_ids, target_id, after);

        let resolved = self.db.resolve(ID_QUICK_PLAY);

        for screen in self.screens.iter_mut() {
            if screen.playlist.id == ID_QUICK_PLAY {
                screen.ids = resolved.clone();
                screen.fetching = false;
            }
        }

        cx.notify();
    }

    pub fn change_rating(&mut self, media_id: &str, rating: i64, cx: &mut Context<Self>) {
        if let Some(mut media) = self.db.get(media_id).cloned() {
            media.rating = rating as f64;
            self.put_media(media, cx);
        }

        self.mutate(
            "changeRating",
            json!({ "mediaID": media_id, "rating": rating }),
            cx,
            |this, data, cx| this.merge_existing_media(&data["changeRating"], cx),
        );
    }

    pub fn restore_media(&mut self, media_ids: Vec<String>, cx: &mut Context<Self>) {
        // Drop the restored rows from the trash view immediately; they reappear in the
        // library on its next load.
        for screen in self.screens.iter_mut() {
            screen.detached.retain(|m| !media_ids.contains(&m.id));
        }

        cx.notify();

        self.request(
            gql::RESTORE_MEDIA,
            json!({ "mediaID": media_ids }),
            cx,
            |this, result, cx| match result {
                Ok(data) => {
                    let count = data["restoreMedia"]
                        .as_array()
                        .map(|a| a.len())
                        .unwrap_or(0);
                    this.toast(
                        ToastKind::Success,
                        format!("Restored {count} item{}", plural(count)),
                        cx,
                    );
                }
                Err(_) => this.toast(ToastKind::Error, "Restore failed", cx),
            },
        );
    }

    pub fn empty_trash(&mut self, cx: &mut Context<Self>) {
        for screen in self.screens.iter_mut() {
            screen.detached.clear();
        }

        cx.notify();

        self.request(
            gql::EMPTY_TRASH,
            json!({}),
            cx,
            |this, result, cx| match result {
                Ok(data) => {
                    let count = data["emptyTrash"].as_u64().unwrap_or(0) as usize;
                    this.toast(
                        ToastKind::Success,
                        format!("Emptied Recently Deleted ({count} item{})", plural(count)),
                        cx,
                    );
                }
                Err(_) => this.toast(ToastKind::Error, "Failed to empty trash", cx),
            },
        );
    }

    fn forget_media(&mut self, ids: &[String], cx: &mut Context<Self>) {
        for id in ids {
            self.db.remove(id);
        }

        for list in self.db.playlists.values_mut() {
            list.items.retain(|item| !ids.contains(item));
        }

        self.db.mark_dirty();

        for id in ids {
            self.media_removed(id, cx);
        }
    }

    pub fn delete_media(
        &mut self,
        media_ids: Vec<String>,
        delete_children: Option<bool>,
        cx: &mut Context<Self>,
    ) {
        self.forget_media(&media_ids, cx);

        let mut vars = json!({ "mediaID": media_ids });
        if let Some(delete_children) = delete_children {
            vars["deleteChildren"] = json!(delete_children);
        }

        self.mutate("deleteMedia", vars, cx, move |this, data, cx| {
            // With deleteChildren the server cascades the delete to nested items; mirror
            // that by dropping any extra ids it reports from the local store too.
            let extra: Vec<String> = data["deleteMedia"]
                .as_array()
                .map(|deleted| {
                    deleted
                        .iter()
                        .filter_map(|m| m["_id"].as_str())
                        .filter(|id| !media_ids.iter().any(|known| known == id))
                        .map(str::to_string)
                        .collect()
                })
                .unwrap_or_default();

            if !extra.is_empty() {
                this.forget_media(&extra, cx);
            }

            this.toast(ToastKind::Success, "Moved to Recently Deleted", cx);
        });
    }

    pub fn add_bookmark(
        &mut self,
        media_id: &str,
        note: &str,
        time: f64,
        youtube: bool,
        cx: &mut Context<Self>,
    ) {
        if !youtube && let Some(mut media) = self.db.get(media_id).cloned() {
            media.bookmarks.push(Bookmark {
                note: note.to_string(),
                time,
            });
            self.put_media(media, cx);
        }

        let mut vars = json!({ "mediaID": media_id, "note": note, "time": time });
        if youtube {
            vars["ytID"] = json!(note);
        }

        self.mutate("addBookmark", vars, cx, |this, data, cx| {
            this.merge_existing_media(&data["addBookmark"], cx)
        });
    }

    pub fn remove_bookmark(&mut self, media_id: &str, time: f64, cx: &mut Context<Self>) {
        if let Some(mut media) = self.db.get(media_id).cloned() {
            media.bookmarks.retain(|b| b.time != time);
            self.put_media(media, cx);
        }

        self.mutate(
            "removeBookmark",
            json!({ "mediaID": media_id, "time": time }),
            cx,
            |this, data, cx| this.merge_existing_media(&data["removeBookmark"], cx),
        );
    }

    pub fn update_bookmark(
        &mut self,
        media_id: &str,
        time: f64,
        note: &str,
        cx: &mut Context<Self>,
    ) {
        if let Some(mut media) = self.db.get(media_id).cloned() {
            for bookmark in media.bookmarks.iter_mut().filter(|b| b.time == time) {
                bookmark.note = note.to_string();
            }
            self.put_media(media, cx);
        }

        self.mutate(
            "updateBookmark",
            json!({ "mediaID": media_id, "time": time, "note": note }),
            cx,
            |this, data, cx| this.merge_existing_media(&data["updateBookmark"], cx),
        );
    }

    // The collection mutations only return `parents { parent { _id name } order }`, without
    // the parent's media type, so only the server-assigned order keys are taken from them.
    fn apply_parent_orders(&mut self, docs: &Value, cx: &mut Context<Self>) {
        let Some(docs) = docs.as_array() else { return };

        for doc in docs {
            let Some(mut media) = doc["_id"].as_str().and_then(|id| self.db.get(id)).cloned()
            else {
                continue;
            };

            let Some(parents) = doc["parents"].as_array() else {
                continue;
            };

            for parent in parents {
                let (Some(id), Some(order)) =
                    (parent["parent"]["_id"].as_str(), parent["order"].as_str())
                else {
                    continue;
                };

                for existing in media.parents.iter_mut().filter(|p| p.parent.id == id) {
                    existing.order = order.to_string();
                }
            }

            self.put_media(media, cx);
        }
    }

    pub fn add_to_collection(
        &mut self,
        media_ids: Vec<String>,
        collection_id: &str,
        position: i32,
        cx: &mut Context<Self>,
    ) {
        let collection = self.db.get(collection_id).cloned();

        if let Some(collection) = &collection {
            for media_id in &media_ids {
                let Some(mut media) = self.db.get(media_id).cloned() else {
                    continue;
                };

                // File the item under the collection locally so it shows up right away. Any
                // existing entry for this collection is dropped first, so a re-add replaces
                // rather than stacks. `order` stays empty: the server owns the
                // fractional-index key and sends the real one back.
                media.parents.retain(|p| p.parent.id != collection_id);
                media.parents.push(Parent {
                    parent: ParentRef {
                        id: collection_id.to_string(),
                        name: collection.name.clone(),
                        media_type: collection.media_type,
                    },
                    order: String::new(),
                });

                self.put_media(media, cx);
            }
        }

        if self.db.playlist(collection_id).is_some() {
            let list = self.db.playlist_mut(collection_id, "");

            // Membership is a set: the API refuses a second parents entry for a collection,
            // so the local list has to refuse one too.
            let fresh: Vec<String> = {
                let mut seen: std::collections::HashSet<&String> = list.items.iter().collect();
                media_ids
                    .iter()
                    .filter(|id| seen.insert(id))
                    .cloned()
                    .collect()
            };

            if !fresh.is_empty() {
                if position == position_type::FRONT {
                    list.items.splice(0..0, fresh);
                } else {
                    list.items.extend(fresh);
                }

                self.playlist_changed(collection_id, cx);
            }
        }

        // In order, one piece after another: each piece's keys follow the last piece's, so
        // the server ends up with the same order as one request for everything. Sent in
        // parallel, pieces would read the same last key and hand out duplicates.
        let chunks = media_ids
            .chunks(COLLECTION_CHUNK)
            .map(|ids| json!({ "mediaID": ids, "collectionID": collection_id, "position": position }))
            .collect();

        self.send_collection_chunks("addToCollection", chunks, cx);
    }

    pub fn delete_collection(
        &mut self,
        media_ids: Vec<String>,
        collection_id: &str,
        cx: &mut Context<Self>,
    ) {
        // Drop the local membership first so the change handler sees up-to-date membership —
        // Quick Play and other client-side lists are tracked here, not in parents.
        if self.db.playlist(collection_id).is_some() {
            self.db
                .playlist_mut(collection_id, "")
                .items
                .retain(|item| !media_ids.contains(item));
        }

        for media_id in &media_ids {
            if let Some(mut media) = self.db.get(media_id).cloned() {
                media.parents.retain(|p| p.parent.id != collection_id);
                self.put_media(media, cx);
            }
        }

        cx.notify();

        if collection_id == ID_QUICK_PLAY {
            return;
        }

        let chunks = media_ids
            .chunks(COLLECTION_CHUNK)
            .map(|ids| json!({ "mediaID": ids, "collectionID": collection_id }))
            .collect();

        self.send_collection_chunks("deleteCollection", chunks, cx);
    }

    /// Send a collection change one piece at a time. A piece that cannot reach the server is
    /// queued along with every piece behind it, so they replay in the same order; one the
    /// server rejects is reported and the rest still go.
    fn send_collection_chunks(
        &mut self,
        op: &'static str,
        mut chunks: Vec<Value>,
        cx: &mut Context<Self>,
    ) {
        if chunks.is_empty() {
            return;
        }

        let vars = chunks.remove(0);
        let query = gql::offline_mutation(op).expect("collection mutations are queueable");

        self.request(query, vars.clone(), cx, move |this, result, cx| {
            match result {
                Ok(data) => this.apply_parent_orders(&data[op], cx),
                Err(err) if err.is_network() || err.is_auth() => {
                    this.queue_mutation(op, vars, cx);
                    for rest in chunks {
                        this.queue_mutation(op, rest, cx);
                    }
                    return;
                }
                Err(err) => this.handle_mutation_error(err, op, vars, cx),
            }

            this.send_collection_chunks(op, chunks, cx);
        });
    }

    /// `updates` is a list of `{ name, value, edit }` (`MediaUpdateInput`).
    pub fn update_media(
        &mut self,
        media_ids: Vec<String>,
        updates: Vec<Value>,
        cx: &mut Context<Self>,
    ) {
        let field = |name: &str| {
            updates
                .iter()
                .find(|u| u["name"] == name)
                .map(|u| &u["value"])
        };

        for media_id in &media_ids {
            let Some(mut media) = self.db.get(media_id).cloned() else {
                continue;
            };

            for update in &updates {
                let name = update["name"].as_str().unwrap_or("");

                if RESERVED_META.contains(&name) {
                    continue;
                }

                match update["edit"].as_i64().unwrap_or(-1) as i32 {
                    update_type::ADD | update_type::EDIT => {
                        let value = parse_meta_value(&update["value"]);

                        match media.metadata.iter_mut().find(|m| m.name == name) {
                            Some(entry) => entry.value = value,
                            None => media.metadata.insert(
                                0,
                                MetaEntry {
                                    name: name.to_string(),
                                    value,
                                },
                            ),
                        }
                    }
                    update_type::DELETE => media.metadata.retain(|m| m.name != name),
                    _ => {}
                }
            }

            let strings = |value: &Value| -> Vec<String> {
                value
                    .as_array()
                    .map(|a| {
                        a.iter()
                            .filter_map(|v| v.as_str().map(str::to_string))
                            .collect()
                    })
                    .unwrap_or_default()
            };

            if let Some(name) = field("name").and_then(|v| v.as_str()) {
                media.name = name.to_string();
            }
            if let Some(tags) = field("tags") {
                media.tags = strings(tags);
            }
            if let Some(description) = field("description").and_then(|v| v.as_str()) {
                media.description = description.to_string();
            }
            if let Some(artwork) = field("artwork") {
                media.artwork = strings(artwork);
            }

            self.put_media(media, cx);
        }

        let chunks: Vec<Vec<String>> = media_ids
            .chunks(UPDATE_CHUNK)
            .map(<[String]>::to_vec)
            .collect();

        self.send_update_chunks(chunks, Value::Array(updates), UpdateProgress::default(), cx);
    }

    /// Send a bulk edit one chunk at a time. Going one after another rather than all at once
    /// keeps the server's S3 work bounded; a chunk that cannot reach the server is queued
    /// along with every chunk behind it, and one the server rejects is counted and skipped.
    fn send_update_chunks(
        &mut self,
        mut chunks: Vec<Vec<String>>,
        updates: Value,
        mut progress: UpdateProgress,
        cx: &mut Context<Self>,
    ) {
        if chunks.is_empty() {
            if progress.updated > 0 {
                self.toast(
                    ToastKind::Success,
                    format!(
                        "Updated {} item{}",
                        progress.updated,
                        plural(progress.updated)
                    ),
                    cx,
                );
            }
            if progress.failed > 0 {
                self.toast(
                    ToastKind::Error,
                    format!(
                        "Update failed for {} item{}",
                        progress.failed,
                        plural(progress.failed)
                    ),
                    cx,
                );
            }
            return;
        }

        let chunk = chunks.remove(0);
        let size = chunk.len();
        let vars = json!({ "mediaID": chunk, "updates": updates });

        self.request(
            gql::UPDATE_MEDIA,
            vars.clone(),
            cx,
            move |this, result, cx| {
                match result {
                    Ok(data) => {
                        if let Some(docs) = data["updateMedia"].as_array() {
                            for doc in docs {
                                this.merge_existing_media(doc, cx);
                            }
                            progress.updated += docs.len();
                        }
                    }
                    Err(err) if err.is_network() || err.is_auth() => {
                        this.queue_mutation("updateMedia", vars, cx);
                        for rest in chunks {
                            this.queue_mutation(
                                "updateMedia",
                                json!({ "mediaID": rest, "updates": updates }),
                                cx,
                            );
                        }

                        if progress.updated > 0 {
                            this.toast(
                                ToastKind::Success,
                                format!(
                                    "Updated {} item{}",
                                    progress.updated,
                                    plural(progress.updated)
                                ),
                                cx,
                            );
                        }
                        // Reachable-but-failing is queued the same way as offline, so don't
                        // claim which one it was — only that the change is kept and retried.
                        this.toast(
                            ToastKind::Error,
                            "Couldn't reach the server — the rest of the update will be retried",
                            cx,
                        );
                        return;
                    }
                    Err(err) => {
                        eprintln!("updateMedia failed: {}", err.message());
                        progress.failed += size;
                    }
                }

                this.send_update_chunks(chunks, updates, progress, cx);
            },
        );
    }

    pub fn add_quick_play(&mut self, media_ids: Vec<String>, cx: &mut Context<Self>) {
        let list = self.db.playlist_mut(ID_QUICK_PLAY, "Quick Play");

        let fresh: Vec<String> = media_ids
            .into_iter()
            .filter(|id| !list.items.contains(id))
            .collect();

        list.items.splice(0..0, fresh);

        self.playlist_changed(ID_QUICK_PLAY, cx);
    }

    pub fn add_play(&mut self, media_id: &str, cx: &mut Context<Self>) {
        // Files opened from disk have no server-side document to count against.
        let Some(mut media) = self.db.get(media_id).cloned() else {
            return;
        };

        let count = media.meta_i64("playCount").unwrap_or(0) + 1;
        media.set_meta("playCount", json!(count));
        media.set_meta("playDate", json!(now_iso()));
        self.put_media(media, cx);

        let token = self.settings.listenbrainz_token.clone();

        self.mutate(
            "addPlay",
            json!({ "mediaID": media_id, "listenBrainzToken": token }),
            cx,
            |this, data, cx| this.merge_existing_media(&data["addPlay"], cx),
        );
    }

    pub fn set_permissions(
        &mut self,
        principle_id: &str,
        media_ids: Vec<String>,
        recursive: bool,
        roles: Vec<i32>,
        cx: &mut Context<Self>,
    ) {
        self.mutate(
            "setPermissions",
            json!({
                "principleID": principle_id,
                "mediaID": media_ids,
                "recursive": recursive,
                "roles": roles
            }),
            cx,
            |this, data, cx| {
                if let Some(docs) = data["setPermissions"].as_array() {
                    for doc in docs {
                        this.merge_existing_media(doc, cx);
                    }
                }
            },
        );
    }

    pub fn add_playlist(
        &mut self,
        name: &str,
        media_type: i32,
        smart: bool,
        rules: Vec<SmartRule>,
        cx: &mut Context<Self>,
    ) {
        let mut vars = json!({ "name": name, "type": media_type, "smart": smart });
        if smart {
            vars["smartQuery"] = json!(rules);
        }

        self.mutate("addPlaylist", vars, cx, |this, _, cx| {
            this.get_collections(cx);
            this.get_playlists(cx);
        });
    }

    pub fn update_playlist_rules(
        &mut self,
        media_id: &str,
        rules: Vec<SmartRule>,
        cx: &mut Context<Self>,
    ) {
        self.mutate(
            "updatePlaylistRules",
            json!({ "mediaID": media_id, "smart": true, "smartQuery": rules }),
            cx,
            |this, data, cx| {
                this.merge_existing_media(&data["updatePlaylistRules"], cx);
                this.get_collections(cx);
            },
        );
    }

    /// Not queued: the media file itself only exists on the server side of an upload that
    /// has already happened, so replaying this later has nothing to point at.
    pub fn add_media(
        &mut self,
        media: Value,
        test_run: bool,
        cx: &mut Context<Self>,
        done: impl FnOnce(&mut Self, Option<Vec<Media>>, &mut Context<Self>) + 'static,
    ) {
        self.request(
            gql::ADD_MEDIA,
            json!({ "media": media, "testRun": test_run }),
            cx,
            move |this, result, cx| match result {
                Ok(data) => {
                    let added = data["addMedia"]
                        .as_array()
                        .map(|docs| docs.iter().filter_map(Media::from_value).collect())
                        .unwrap_or_default();
                    done(this, Some(added), cx);
                }
                Err(_) => {
                    this.toast(ToastKind::Error, "Could not add media", cx);
                    done(this, None, cx);
                }
            },
        );
    }

    /// A one-off GraphQL call whose result goes straight back to the caller (signed upload
    /// URLs, artwork search).
    pub fn query(
        &mut self,
        query: &'static str,
        variables: Value,
        cx: &mut Context<Self>,
        done: impl FnOnce(&mut Self, Result<Value, ApiError>, &mut Context<Self>) + 'static,
    ) {
        self.request(query, variables, cx, done);
    }
}

/// Pull `ids` out of `items` and put them back, in the order given, immediately before or
/// after `target`. Leaves `items` untouched when the target is missing or is itself moving.
fn move_block(items: &mut Vec<String>, ids: &[String], target: &str, after: bool) {
    if ids.iter().any(|id| id == target) || !items.iter().any(|id| id == target) {
        return;
    }

    let block: Vec<String> = ids
        .iter()
        .filter(|id| items.contains(id))
        .cloned()
        .collect();

    items.retain(|id| !block.contains(id));

    if let Some(position) = items.iter().position(|id| id == target) {
        let at = if after { position + 1 } else { position };
        items.splice(at..at, block);
    }
}
