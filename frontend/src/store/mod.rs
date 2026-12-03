//! The central store. One entity owns the local mirror, the signed-in user, navigation,
//! playback and the offline queue; every view reads from it and re-renders when it notifies.
//! It wires the same GraphQL operations as `frontend/src/components/AppStore.svelte.ts` and
//! `expo/components/AppStore.tsx` — keep the three in step when adding operations.

mod artwork;
mod mutations;
mod playback;
mod scrub_thumbs;
mod transcriptions;
mod transfers;

use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::{Duration, Instant};

use gpui_kit::{AppContext as _, Context, EventEmitter, Task};
use serde_json::{Value, json};

use crate::api::{Api, ApiError};
use crate::db::Db;
use crate::gql;
use crate::model::{
    ID_ALBUMS, ID_LIBRARY, ID_QUICK_PLAY, ID_TRASH, Media, PlaylistClient, Recommendations,
    Transfer, User, media_type,
};
use crate::now_playing::{NowPlaying, NowPlayingInfo};
use crate::player::Player;
use crate::remote::Remote;
use crate::settings::{Settings, data_dir};
use crate::util::Cue;

pub use playback::PlayerState;
pub use scrub_thumbs::ScrubPreview;
pub use transcriptions::{Transcription, TranscriptionState};
pub use transfers::ActiveTransfer;

const PROBE_MIN_DELAY: Duration = Duration::from_secs(5);
const PROBE_MAX_DELAY: Duration = Duration::from_secs(60);

// How long a failed page of playlist media is left alone before the pager may ask for it
// again. Long enough that a failing server isn't hammered, short enough that the next scroll
// past the bottom of a recovered list still pages in.
const PAGE_RETRY_COOLDOWN: Duration = Duration::from_secs(15);

const PAGE_SIZE: i64 = 10;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ToastKind {
    Success,
    Error,
}

#[derive(Clone, Debug)]
pub enum StoreEvent {
    Toast(ToastKind, String),
    /// A "Show in Collection" target has loaded and should be scrolled into view.
    Reveal(String),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ActiveView {
    Media,
    Recommendations,
}

/// One entry in the navigation stack: a playlist, album or collection and what it lists.
pub struct Screen {
    pub serial: u64,
    pub playlist: PlaylistClient,
    pub ids: Vec<String>,
    /// Rows that are not in the mirror: the recycle bin lives in its own server collection.
    pub detached: Vec<Media>,
    pub fetching: bool,
    /// True while fetching the whole playlist at once (cloud sync), distinct from paging.
    pub syncing: bool,
    in_flight: HashSet<String>,
    page_failed_at: HashMap<String, Instant>,
    revealed: bool,
}

#[derive(Default)]
pub struct SearchState {
    pub query: String,
    pub ids: Vec<String>,
    pub fetching: bool,
    /// The last page came back with nothing new.
    pub ended: bool,
}

pub struct Store {
    pub settings: Settings,
    pub db: Db,
    api: Arc<Api>,

    pub user: User,
    pub signup: bool,

    pub online: bool,
    probe_delay: Duration,
    probe_task: Option<Task<()>>,
    probing: bool,
    // Set when paging was cut short because the app was offline, rather than because the
    // server said there was nothing left. Reconnect uses it to put the pager back to work.
    paging_paused_offline: bool,
    refreshed_user: String,

    pub screens: Vec<Screen>,
    next_serial: u64,
    pub active_view: ActiveView,
    pub is_playlist_end: bool,
    pub media_list_head: Option<Media>,

    pub playlists: Vec<String>,
    pub playlists_fetching: bool,
    pub collections: Vec<Media>,
    pub users: Vec<User>,
    pub users_fetching: bool,

    pub recommendations: Recommendations,
    pub recommendations_fetching: bool,

    pub search: SearchState,

    pub current_media: Media,
    pub edit_media: Vec<Media>,
    pub shuffle: bool,
    /// 0 = off, 1 = repeat the whole queue, 2 = repeat the current track.
    pub repeat: u8,
    shuffle_order: Vec<String>,

    player: Player,
    pub player_state: PlayerState,
    pub subtitles: Vec<Cue>,
    last_source_id: String,
    /// Stream URL on the API's authenticated `/files` route -> the presigned URL it
    /// redirects to, and when that was fetched (see `Api::resolve_storage_url`).
    signed_sources: HashMap<String, (String, Instant)>,

    pub transfers: Vec<Transfer>,
    active_transfer: Option<ActiveTransfer>,
    /// Subtitle generation jobs, shown in the notifications drawer.
    pub transcriptions: Vec<Transcription>,
    /// The id of the job running now.
    active_transcription: Option<String>,

    pub syncing_mutations: bool,
    flushing: bool,
    retry_task: Option<Task<()>>,
    retry_delay: Duration,

    remote: Option<Remote>,
    last_remote_status: String,
    now_playing: Option<NowPlaying>,
    wake_lock: crate::wake_lock::WakeLock,
    /// What the system was last told, and when.
    now_playing_shown: Option<(NowPlayingInfo, Instant)>,

    art: artwork::ArtCache,
    scrub_thumbs: scrub_thumbs::ScrubThumbs,
    /// A seek-bar hover the UI driver asked for, picked up by the seek scrubber.
    #[cfg(feature = "ui-driver")]
    pub driver_hover: Option<f32>,

    _tasks: Vec<Task<()>>,
}

impl EventEmitter<StoreEvent> for Store {}

impl Store {
    pub fn new(cx: &mut Context<Self>) -> Self {
        let settings = Settings::load();
        let api = Api::new(data_dir().join("cookies.json"));
        let db = Db::load();
        let user = settings.user.clone().unwrap_or_default();
        let volume = settings.volume.unwrap_or(0.3);

        let mut player = Player::new();
        player.set_volume(volume);

        let mut store = Self {
            settings,
            db,
            api,
            user,
            signup: false,
            online: true,
            probe_delay: PROBE_MIN_DELAY,
            probe_task: None,
            probing: false,
            paging_paused_offline: false,
            refreshed_user: String::new(),
            screens: Vec::new(),
            next_serial: 0,
            active_view: ActiveView::Recommendations,
            is_playlist_end: false,
            media_list_head: None,
            playlists: Vec::new(),
            playlists_fetching: false,
            collections: Vec::new(),
            users: Vec::new(),
            users_fetching: false,
            recommendations: Recommendations::default(),
            recommendations_fetching: false,
            search: SearchState::default(),
            current_media: Media::default(),
            edit_media: Vec::new(),
            shuffle: false,
            repeat: 0,
            shuffle_order: Vec::new(),
            player,
            player_state: PlayerState::new(volume),
            subtitles: Vec::new(),
            last_source_id: String::new(),
            signed_sources: HashMap::new(),
            transfers: Vec::new(),
            active_transfer: None,
            transcriptions: Vec::new(),
            active_transcription: None,
            syncing_mutations: false,
            flushing: false,
            retry_task: None,
            retry_delay: mutations::RETRY_MIN_DELAY,
            remote: None,
            last_remote_status: String::new(),
            now_playing: None,
            wake_lock: crate::wake_lock::WakeLock::new(),
            now_playing_shown: None,
            art: artwork::ArtCache::default(),
            scrub_thumbs: scrub_thumbs::ScrubThumbs::default(),
            #[cfg(feature = "ui-driver")]
            driver_hover: None,
            _tasks: Vec::new(),
        };

        store.nav_reset(
            PlaylistClient::new(ID_LIBRARY, "Library", media_type::PLAYLIST),
            cx,
        );

        store.start_autosave(cx);
        store.start_ticker(cx);
        store.start_remote(cx);
        store.after_sign_in(cx);

        store
    }

    // ---------------------------------------------------------------- plumbing

    pub fn toast(&mut self, kind: ToastKind, message: impl Into<String>, cx: &mut Context<Self>) {
        cx.emit(StoreEvent::Toast(kind, message.into()));
    }

    /// Run a GraphQL operation off the main thread and hand the result back to the store.
    /// Whatever the outcome, it also feeds the connectivity state and the session.
    fn request(
        &mut self,
        query: &'static str,
        variables: Value,
        cx: &mut Context<Self>,
        done: impl FnOnce(&mut Self, Result<Value, ApiError>, &mut Context<Self>) + 'static,
    ) {
        let api = self.api.clone();
        let base = self.settings.api_url.clone();
        let call = cx.background_spawn(async move { api.graphql(&base, query, variables) });

        cx.spawn(async move |this, cx| {
            let result = call.await;

            this.update(cx, |this, cx| {
                this.note_result(&result, cx);
                done(this, result, cx);
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn note_result(&mut self, result: &Result<Value, ApiError>, cx: &mut Context<Self>) {
        match result {
            // Nothing answered. The cached user keeps the session alive so an offline
            // launch stays in the app instead of bouncing to the login screen.
            Err(ApiError::Unreachable) => self.set_online(false, cx),
            Err(ApiError::Auth) => {
                self.set_online(true, cx);
                self.user = User::default();
                self.settings.user = None;
                self.settings.save();
            }
            // The request completed — whatever the payload says, the API is reachable.
            _ => self.set_online(true, cx),
        }
    }

    fn start_autosave(&mut self, cx: &mut Context<Self>) {
        let task = cx.spawn(async move |this, cx| {
            loop {
                cx.background_executor().timer(Duration::from_secs(5)).await;

                let Ok(snapshot) = this.update(cx, |this, _| this.db.snapshot()) else {
                    break;
                };

                if let Some(bytes) = snapshot {
                    cx.background_spawn(async move { Db::write(&bytes) }).await;
                }
            }
        });

        self._tasks.push(task);
    }

    /// The HTTP client, for work outside the store (app updates).
    pub fn api(&self) -> Arc<Api> {
        self.api.clone()
    }

    /// Flush the mirror on quit.
    pub fn shutdown(&mut self) {
        self.settings.volume = Some(self.player_state.volume);
        self.settings.save();
        self.db.save_now();
    }

    // ------------------------------------------------------------ connectivity

    // The flag is fed from what actually happened to the last API request. Whenever the app
    // believes it is offline, a cheap probe runs on an exponential backoff until the API
    // answers again. That probe is what flips the app back online and wakes the offline
    // queue, so the queue never replays into a dead connection.
    fn set_online(&mut self, next: bool, cx: &mut Context<Self>) {
        if self.online == next {
            // Already offline and still failing: make sure a retry stays scheduled.
            if !next {
                self.schedule_probe(cx);
            }
            return;
        }

        self.online = next;

        if next {
            self.probe_task = None;
            self.probe_delay = PROBE_MIN_DELAY;
            self.on_reconnect(cx);
        } else {
            self.schedule_probe(cx);
        }

        cx.notify();
    }

    fn schedule_probe(&mut self, cx: &mut Context<Self>) {
        if self.probe_task.is_some() {
            return;
        }

        let delay = self.probe_delay;
        self.probe_delay = (self.probe_delay * 2).min(PROBE_MAX_DELAY);

        self.probe_task = Some(cx.spawn(async move |this, cx| {
            cx.background_executor().timer(delay).await;

            this.update(cx, |this, cx| {
                this.probe_task = None;
                this.run_probe(cx);
            })
            .ok();
        }));
    }

    fn run_probe(&mut self, cx: &mut Context<Self>) {
        // Only ever probe while we think we are offline — an online app already has real
        // requests telling it the truth.
        if self.probing || self.online {
            return;
        }

        self.probing = true;

        let api = self.api.clone();
        let base = self.settings.api_url.clone();
        let probe = cx.background_spawn(async move { api.probe(&base) });

        cx.spawn(async move |this, cx| {
            let reachable = probe.await;

            this.update(cx, |this, cx| {
                this.probing = false;

                if reachable {
                    this.set_online(true, cx);
                } else {
                    this.schedule_probe(cx);
                }
            })
            .ok();
        })
        .detach();
    }

    /// Probe now instead of waiting out the backoff. A no-op while the app already believes
    /// it is online, so it is safe to hang off moments like the window regaining focus.
    pub fn check_connection(&mut self, cx: &mut Context<Self>) {
        self.probe_task = None;
        self.probe_delay = PROBE_MIN_DELAY;
        self.run_probe(cx);
    }

    fn on_reconnect(&mut self, cx: &mut Context<Self>) {
        // The connection is new, so don't make the queue serve out a backoff earned while
        // the old one was failing.
        self.reset_retry_delay();
        self.send_offline_mutations(cx);

        // Offline, `get_playlist_media` marks the visible list as ended so the pager stops
        // asking for a page nothing can serve. Take that back now the API answers again.
        if self.paging_paused_offline {
            self.paging_paused_offline = false;
            self.is_playlist_end = false;
        }

        self.refresh_user(cx);

        if self.active_view == ActiveView::Recommendations {
            self.fetch_recommendations(cx);
        }
    }

    // -------------------------------------------------------------------- auth

    fn set_user(&mut self, user: User) {
        self.user = user.clone();
        self.settings.user = (!user.id.is_empty()).then_some(user);
        self.settings.save();
    }

    pub fn login(
        &mut self,
        username: String,
        password: String,
        cx: &mut Context<Self>,
        done: impl FnOnce(&mut Self, Result<(), ApiError>, &mut Context<Self>) + 'static,
    ) {
        // Anything with an @ and a dot is sent as an email, like the web form's regex.
        let looks_like_email = username
            .split_once('@')
            .is_some_and(|(name, domain)| !name.is_empty() && domain.contains('.'));

        let mut input = json!({ "password": password });
        input[if looks_like_email {
            "email"
        } else {
            "username"
        }] = json!(username);

        self.request(
            gql::LOGIN,
            json!({ "authInput": input }),
            cx,
            move |this, result, cx| match result {
                Ok(data) => {
                    if let Ok(user) = serde_json::from_value::<User>(data["auth"].clone()) {
                        this.set_user(user);
                        this.after_sign_in(cx);
                    }
                    done(this, Ok(()), cx);
                }
                Err(err) => done(this, Err(err), cx),
            },
        );
    }

    pub fn register(
        &mut self,
        input: Value,
        cx: &mut Context<Self>,
        done: impl FnOnce(&mut Self, Result<(), ApiError>, &mut Context<Self>) + 'static,
    ) {
        self.request(
            gql::REGISTER,
            json!({ "registerInput": input }),
            cx,
            move |this, result, cx| match result {
                Ok(data) => {
                    if let Ok(user) = serde_json::from_value::<User>(data["register"].clone()) {
                        this.set_user(user);
                        this.signup = false;
                        this.after_sign_in(cx);
                    }
                    done(this, Ok(()), cx);
                }
                Err(err) => done(this, Err(err), cx),
            },
        );
    }

    pub fn logout(&mut self, cx: &mut Context<Self>) {
        self.request(gql::LOGOUT, json!({}), cx, |this, _, cx| {
            this.set_user(User::default());
            this.api.clear_cookies();
            this.stop_playback(cx);
            this.reset_store(cx);
        });
    }

    /// Everything that should happen once there is a signed-in user: load the sidebar and
    /// flush anything a previous session queued. Keyed on the user as well as the mirror,
    /// because a queue held back by an expired session has to go out on the next sign-in.
    fn after_sign_in(&mut self, cx: &mut Context<Self>) {
        if self.user.id.is_empty() {
            return;
        }

        self.get_playlists(cx);
        self.refresh_user(cx);
        self.send_offline_mutations(cx);
        self.load_current_screen(cx);

        if self.active_view == ActiveView::Recommendations {
            self.fetch_recommendations(cx);
        }
    }

    // Refresh the cached user once per signed-in session, not on every change. Going
    // offline clears the guard so the user is refreshed again on the way back up.
    fn refresh_user(&mut self, cx: &mut Context<Self>) {
        if !self.online {
            self.refreshed_user.clear();
            return;
        }

        if self.user.id.is_empty() || self.refreshed_user == self.user.id {
            return;
        }

        self.refreshed_user = self.user.id.clone();

        self.request(gql::GET_USER_INFO, json!({}), cx, |this, result, _| {
            if let Ok(data) = result
                && let Ok(user) = serde_json::from_value::<User>(data["getUserInfo"].clone())
                && !user.id.is_empty()
            {
                this.set_user(user);
            }
        });

        // The bucket media is served from is server configuration, so learn it alongside
        // the user. Older APIs without the query leave the cached value (or the `/media/`
        // fallback in `server_rel_path`) in place.
        self.request(gql::STORAGE_PREFIX, json!({}), cx, |this, result, _| {
            if let Ok(data) = result
                && let Some(prefix) = data["storagePrefix"].as_str()
                && !prefix.is_empty()
                && this.settings.storage_prefix != prefix
            {
                this.settings.storage_prefix = prefix.to_string();
                this.settings.save();
            }
        });
    }

    pub fn save_settings(&mut self, cx: &mut Context<Self>) {
        self.settings.save();
        cx.notify();
    }

    // -------------------------------------------------------------- navigation

    fn new_screen(&mut self, playlist: PlaylistClient) -> Screen {
        self.next_serial += 1;

        Screen {
            serial: self.next_serial,
            playlist,
            ids: Vec::new(),
            detached: Vec::new(),
            fetching: false,
            syncing: false,
            in_flight: HashSet::new(),
            page_failed_at: HashMap::new(),
            revealed: false,
        }
    }

    pub fn screen(&self) -> &Screen {
        self.screens.last().expect("the stack always has a screen")
    }

    fn screen_by_serial(&mut self, serial: u64) -> Option<&mut Screen> {
        self.screens.iter_mut().find(|s| s.serial == serial)
    }

    pub fn nav_add(&mut self, playlist: PlaylistClient, cx: &mut Context<Self>) {
        let screen = self.new_screen(playlist);
        self.screens.push(screen);
        self.load_current_screen(cx);
        cx.notify();
    }

    pub fn nav_prev(&mut self, cx: &mut Context<Self>) {
        if self.screens.len() > 1 {
            self.screens.pop();
            self.load_current_screen(cx);
            cx.notify();
        }
    }

    pub fn nav_reset(&mut self, playlist: PlaylistClient, cx: &mut Context<Self>) {
        let screen = self.new_screen(playlist);
        self.screens = vec![screen];
        self.load_current_screen(cx);
        cx.notify();
    }

    /// Switch the right-hand pane back to the media list and open a playlist.
    pub fn go_to_playlist(&mut self, playlist: PlaylistClient, cx: &mut Context<Self>) {
        self.active_view = ActiveView::Media;
        self.nav_reset(playlist, cx);
    }

    pub fn show_recommendations(&mut self, cx: &mut Context<Self>) {
        self.active_view = ActiveView::Recommendations;
        self.fetch_recommendations(cx);
        cx.notify();
    }

    fn load_current_screen(&mut self, cx: &mut Context<Self>) {
        if self.user.id.is_empty() {
            return;
        }

        let Some(screen) = self.screens.last() else {
            return;
        };

        let serial = screen.serial;
        let target = screen.playlist.offset_id.clone();

        // If the reveal target is already in this collection's cached item list, skip the
        // full sync and page normally. Otherwise ("Show in Collection" on an item not yet
        // loaded) load the whole collection at once so the target row is guaranteed present.
        let cached = !target.is_empty() && self.db.is_in_playlist(&screen.playlist.id, &target);
        let limit = if !target.is_empty() && !cached {
            0
        } else {
            PAGE_SIZE
        };

        self.get_playlist_media(serial, limit, String::new(), cx);
    }

    /// The rows the current screen shows, in order.
    pub fn screen_items(&self) -> Vec<&Media> {
        let screen = self.screen();

        if screen.playlist.id == ID_TRASH {
            return screen.detached.iter().collect();
        }

        screen.ids.iter().filter_map(|id| self.db.get(id)).collect()
    }

    pub fn in_quick_play(&self, media_id: &str) -> bool {
        self.db.is_in_playlist(ID_QUICK_PLAY, media_id)
    }

    pub fn is_local(&self, media_id: &str) -> bool {
        self.db
            .get(media_id)
            .is_some_and(|m| !m.local_location.is_empty())
    }

    // ------------------------------------------------- mirror change tracking

    /// Store a document and let every view that shows it catch up — the job LokiJS's
    /// collection `update` events did.
    pub(crate) fn put_media(&mut self, media: Media, cx: &mut Context<Self>) {
        self.db.put(media.clone());
        self.media_changed(&media, cx);
    }

    pub(crate) fn merge_media(&mut self, value: &Value, cx: &mut Context<Self>) -> Option<Media> {
        let media = self.db.upsert(value)?;
        self.media_changed(&media, cx);
        Some(media)
    }

    fn merge_existing_media(&mut self, value: &Value, cx: &mut Context<Self>) {
        if let Some(media) = self.db.merge_existing(value) {
            self.media_changed(&media, cx);
        }
    }

    fn media_changed(&mut self, updated: &Media, cx: &mut Context<Self>) {
        for media in self.edit_media.iter_mut() {
            if media.id == updated.id {
                *media = updated.clone();
            }
        }

        if self.current_media.id == updated.id {
            self.current_media = updated.clone();
        }

        if self
            .media_list_head
            .as_ref()
            .is_some_and(|head| head.id == updated.id)
        {
            self.media_list_head = Some(updated.clone());
        }

        for screen in self.screens.iter_mut() {
            let protected_view = screen.playlist.id == ID_LIBRARY
                || screen.playlist.id == ID_ALBUMS
                || screen.playlist.media_type == media_type::ALBUM;

            // Quick Play (and other client-side lists) track membership in the playlists
            // collection, not in the media's parents — so check both before dropping the item.
            let is_member = updated
                .parents
                .iter()
                .any(|p| p.parent.id == screen.playlist.id)
                || self.db.is_in_playlist(&screen.playlist.id, &updated.id);

            if !protected_view && !is_member {
                screen.ids.retain(|id| id != &updated.id);
            }
        }

        cx.notify();
    }

    fn media_removed(&mut self, id: &str, cx: &mut Context<Self>) {
        if self.current_media.id == id {
            self.stop_playback(cx);
        }

        for screen in self.screens.iter_mut() {
            screen.ids.retain(|existing| existing != id);
        }

        self.playlists.retain(|existing| existing != id);
        self.search.ids.retain(|existing| existing != id);

        cx.notify();
    }

    /// A local playlist gained items: any screen showing it picks up the new rows.
    fn playlist_changed(&mut self, playlist_id: &str, cx: &mut Context<Self>) {
        let resolved = self.db.resolve(playlist_id);

        for screen in self.screens.iter_mut() {
            if screen.playlist.id == playlist_id {
                for id in &resolved {
                    if !screen.ids.contains(id) {
                        screen.ids.push(id.clone());
                    }
                }
            }
        }

        cx.notify();
    }

    pub fn reset_store(&mut self, cx: &mut Context<Self>) {
        self.db.reset();
        self.playlists.clear();
        self.collections.clear();
        self.search = SearchState::default();

        for screen in self.screens.iter_mut() {
            screen.ids.clear();
            screen.detached.clear();
        }

        self.get_users(cx);
        self.get_collections(cx);
        self.get_playlists(cx);
        self.load_current_screen(cx);
        cx.notify();
    }

    // ----------------------------------------------------------------- queries

    /// Publish what the mirror holds for an item, then refresh it from the API.
    pub fn get_media(
        &mut self,
        media_id: &str,
        set_current: bool,
        set_head: bool,
        cx: &mut Context<Self>,
    ) {
        if let Some(media) = self
            .db
            .get(media_id)
            .or(self.db.local.get(media_id))
            .cloned()
        {
            if set_head {
                self.media_list_head = Some(media.clone());
            }
            if set_current {
                self.set_current(media, cx);
            }
        }

        // Offline: whatever the mirror held is already published above. Files opened from
        // disk never exist on the server.
        if !self.online || self.db.local.contains_key(media_id) {
            return;
        }

        self.request(
            gql::GET_MEDIA,
            json!({ "mediaID": media_id }),
            cx,
            move |this, result, cx| {
                let Ok(data) = result else { return };

                if let Some(media) = this.merge_media(&data["getMedia"], cx) {
                    if set_head {
                        this.media_list_head = Some(media.clone());
                    }
                    if set_current {
                        this.set_current(media, cx);
                    }
                }
            },
        );
    }

    pub fn get_collections(&mut self, cx: &mut Context<Self>) {
        let cached = |db: &Db| {
            let mut found: Vec<Media> = db
                .media
                .values()
                .filter(|m| matches!(m.media_type, media_type::PLAYLIST | media_type::COLLECTION))
                .cloned()
                .collect();
            found.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
            found
        };

        self.collections = cached(&self.db);

        if !self.online {
            return;
        }

        self.request(
            gql::GET_MEDIA_BY_TYPE,
            json!({ "mediaType": [media_type::PLAYLIST, media_type::COLLECTION] }),
            cx,
            move |this, result, cx| {
                let Ok(data) = result else { return };
                let Some(items) = data["getMediaByType"].as_array() else {
                    return;
                };

                let mut collections = Vec::new();

                for item in items {
                    if let Some(media) = this.merge_media(item, cx) {
                        this.db.playlist_mut(&media.id, &media.name);
                        collections.push(media);
                    }
                }

                this.collections = collections;
            },
        );
    }

    fn cached_playlists(&self) -> Vec<String> {
        let mut found: Vec<&Media> = self
            .db
            .media
            .values()
            .filter(|m| m.media_type == media_type::PLAYLIST)
            .collect();

        found.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        found.into_iter().map(|m| m.id.clone()).collect()
    }

    pub fn get_playlists(&mut self, cx: &mut Context<Self>) {
        self.playlists = self.cached_playlists();

        // Offline: show the cached playlists rather than spending a request.
        if !self.online || self.user.id.is_empty() {
            self.playlists_fetching = false;
            return;
        }

        self.playlists_fetching = true;

        self.request(
            gql::GET_MEDIA_BY_TYPE,
            json!({ "mediaType": [media_type::PLAYLIST] }),
            cx,
            move |this, result, cx| {
                this.playlists_fetching = false;

                let Ok(data) = result else { return };
                let Some(items) = data["getMediaByType"].as_array() else {
                    return;
                };

                let mut ids = Vec::new();

                for item in items {
                    if let Some(media) = this.merge_media(item, cx) {
                        this.db.playlist_mut(&media.id, &media.name);
                        ids.push(media.id);
                    }
                }

                this.playlists = ids;
            },
        );
    }

    pub fn get_users(&mut self, cx: &mut Context<Self>) {
        self.users = self.db.users.clone();

        if !self.online {
            self.users_fetching = false;
            return;
        }

        self.users_fetching = true;

        self.request(gql::GET_USERS, json!({}), cx, |this, result, _| {
            this.users_fetching = false;

            if let Ok(data) = result
                && let Ok(users) = serde_json::from_value::<Vec<User>>(data["getUsers"].clone())
            {
                this.db.users = users.clone();
                this.db.mark_dirty();
                this.users = users;
            }
        });
    }

    pub fn get_playlist_media(
        &mut self,
        serial: u64,
        limit: i64,
        media_id: String,
        cx: &mut Context<Self>,
    ) {
        let online = self.online;
        let Some(screen) = self.screen_by_serial(serial) else {
            return;
        };

        let playlist = screen.playlist.clone();

        // The recycle bin lives in its own collection on the server and isn't paginated,
        // so it bypasses the normal playlist/media-collection plumbing entirely.
        if playlist.id == ID_TRASH {
            if media_id.is_empty() {
                self.get_deleted_media(serial, cx);
            }
            return;
        }

        // The pager re-arms itself every time a request settles — and a load can fire
        // alongside it. Collapse a request that is already on its way rather than sending
        // the same page twice.
        let request_key = format!("{}:{}:{}", playlist.id, media_id, limit);
        if screen.in_flight.contains(&request_key) {
            return;
        }

        // Same story for a page that just failed against a server that *is* answering — a
        // 502 from a gateway, say. Nothing flips the app offline there, so only a cooldown
        // stops the pager asking for that page as fast as the server can refuse it. Paging
        // is the automatic trigger, so it is the only one held back.
        if !media_id.is_empty()
            && screen
                .page_failed_at
                .get(&request_key)
                .is_some_and(|at| at.elapsed() < PAGE_RETRY_COOLDOWN)
        {
            return;
        }

        // limit == 0 grabs the whole playlist at once; show a dedicated sync indicator.
        if limit == 0 {
            screen.syncing = true;
        }

        let first_page = media_id.is_empty();

        if first_page {
            screen.ids.clear();
            screen.fetching = true;
        }

        let known = self.db.playlist(&playlist.id).is_some();
        let resolved = self.db.resolve(&playlist.id);

        if first_page {
            self.get_media(&playlist.id, false, true, cx);
            self.is_playlist_end = false;
        }

        if !known {
            self.db.playlist_mut(&playlist.id, &playlist.name);
        }

        let screen = self
            .screen_by_serial(serial)
            .expect("the screen was just looked up");

        if known {
            let change_list_exists = !resolved.is_empty() && first_page;
            screen.ids = resolved;
            screen.fetching = !change_list_exists;
        } else {
            screen.ids.clear();
            screen.fetching = true;
        }

        // Quick Play only exists on this device.
        if playlist.id == ID_QUICK_PLAY {
            screen.fetching = false;
            screen.syncing = false;
            cx.notify();
            return;
        }

        // Offline: the mirror resolved above is the whole list we can show. Stop the spinner
        // and mark the playlist ended so the pager doesn't re-arm into a retry loop —
        // reconnect lifts that again.
        if !online {
            screen.fetching = false;
            screen.syncing = false;
            self.paging_paused_offline = true;
            self.is_playlist_end = true;
            cx.notify();
            return;
        }

        screen.in_flight.insert(request_key.clone());
        screen.page_failed_at.remove(&request_key);
        cx.notify();

        self.request(
            gql::GET_PLAYLIST_MEDIA,
            json!({ "playlist": playlist.input(), "limit": limit, "mediaID": media_id }),
            cx,
            move |this, result, cx| {
                let items = result
                    .as_ref()
                    .ok()
                    .and_then(|data| data["getPlaylistMedia"].as_array().cloned());

                match items {
                    Some(items) => {
                        // limit == 0 fetched the whole playlist: nothing left to page in.
                        if this.screens.last().is_some_and(|s| s.serial == serial) {
                            this.is_playlist_end = limit == 0 || items.is_empty();
                        }

                        let mut fetched = Vec::new();

                        for item in &items {
                            if let Some(media) = this.merge_media(item, cx) {
                                fetched.push(media.id);
                            }
                        }

                        let list = this.db.playlist_mut(&playlist.id, &playlist.name);

                        if limit == 0 {
                            list.items = fetched;
                        } else {
                            for id in fetched {
                                if !list.items.contains(&id) {
                                    list.items.push(id);
                                }
                            }
                        }

                        let resolved = this.db.resolve(&playlist.id);

                        if let Some(screen) = this.screen_by_serial(serial) {
                            screen.ids = resolved;
                            screen.fetching = false;
                            screen.syncing = false;
                            screen.in_flight.remove(&request_key);
                        }

                        this.maybe_reveal(serial, cx);
                    }
                    None => {
                        if let Some(screen) = this.screen_by_serial(serial) {
                            screen
                                .page_failed_at
                                .insert(request_key.clone(), Instant::now());
                            screen.fetching = false;
                            screen.syncing = false;
                            screen.in_flight.remove(&request_key);
                        }
                    }
                }
            },
        );
    }

    /// Page in the next slice of the current screen. Called by the list as its end scrolls
    /// into view; every guard the web pager's sentinel had applies here.
    pub fn load_more(&mut self, cx: &mut Context<Self>) {
        let screen = self.screen();

        if !self.online || screen.fetching || self.is_playlist_end || screen.ids.is_empty() {
            return;
        }

        let serial = screen.serial;
        let playlist_id = screen.playlist.id.clone();

        // The server pages a plain playlist/collection from the cursor's order key in that
        // collection. A row added here whose addToCollection is still queued, or parked in
        // Failed changes, sits at the bottom of the local list with no key — the server
        // doesn't have it as a member yet — so using it as the cursor fails every page and
        // the list stops growing. Page from the last row the server has keyed instead. Lists
        // whose rows carry no entry for this collection at all (Library, Albums, smart
        // playlists, albums) page by their own cursor and keep using the last row.
        let mut has_entries = false;
        let keyed = screen.ids.iter().rev().find(|id| {
            self.db.get(id).is_some_and(|media| {
                media
                    .parents
                    .iter()
                    .filter(|p| p.parent.id == playlist_id)
                    .any(|p| {
                        has_entries = true;
                        !p.order.is_empty()
                    })
            })
        });
        let last = match keyed {
            Some(id) => id.clone(),
            None if has_entries => return,
            None => screen.ids.last().cloned().unwrap_or_default(),
        };

        self.get_playlist_media(serial, PAGE_SIZE, last, cx);
    }

    /// Fetch the whole playlist/collection in one go (cloud sync).
    pub fn sync_screen(&mut self, cx: &mut Context<Self>) {
        let serial = self.screen().serial;
        self.get_playlist_media(serial, 0, String::new(), cx);
    }

    // Scroll to the "Show in Collection" target once its collection has finished loading.
    // Each screen is revealed at most once so paging doesn't re-trigger the scroll.
    fn maybe_reveal(&mut self, serial: u64, cx: &mut Context<Self>) {
        let Some(screen) = self.screen_by_serial(serial) else {
            return;
        };

        let target = screen.playlist.offset_id.clone();

        if !target.is_empty() && !screen.revealed && screen.ids.contains(&target) {
            screen.revealed = true;
            cx.emit(StoreEvent::Reveal(target));
        }
    }

    pub fn refresh_screen(&mut self, cx: &mut Context<Self>) {
        let serial = self.screen().serial;
        let playlist = self.screen().playlist.clone();

        if playlist.id == ID_TRASH {
            self.get_deleted_media(serial, cx);
            return;
        }

        let Some(list) = self.db.playlist(&playlist.id) else {
            return;
        };

        let count = list.items.len();
        let resolved = self.db.resolve(&playlist.id);

        if let Some(screen) = self.screen_by_serial(serial) {
            screen.ids = resolved;
            screen.fetching = false;
        }

        // Nothing to refresh against while offline; the cached list is already on screen.
        if !self.online || count == 0 {
            cx.notify();
            return;
        }

        if let Some(screen) = self.screen_by_serial(serial) {
            screen.fetching = true;
        }

        cx.notify();

        self.request(
            gql::GET_PLAYLIST_MEDIA,
            json!({ "playlist": playlist.input(), "limit": count, "mediaID": "" }),
            cx,
            move |this, result, cx| {
                if let Ok(data) = result
                    && let Some(items) = data["getPlaylistMedia"].as_array()
                {
                    let mut fetched = Vec::new();

                    for item in items {
                        if let Some(media) = this.merge_media(item, cx) {
                            fetched.push(media.id);
                        }
                    }

                    this.db.playlist_mut(&playlist.id, &playlist.name).items = fetched;

                    let resolved = this.db.resolve(&playlist.id);
                    if let Some(screen) = this.screen_by_serial(serial) {
                        screen.ids = resolved;
                    }
                }

                // Offline or failed: the list already shows the cached items.
                if let Some(screen) = this.screen_by_serial(serial) {
                    screen.fetching = false;
                }
            },
        );
    }

    /// Loads the recycle bin ("Recently Deleted"). These items live in a separate server
    /// collection and are never written into the local mirror.
    fn get_deleted_media(&mut self, serial: u64, cx: &mut Context<Self>) {
        let online = self.online;
        self.is_playlist_end = true;

        let Some(screen) = self.screen_by_serial(serial) else {
            return;
        };

        screen.detached.clear();
        screen.syncing = false;
        screen.fetching = online;
        cx.notify();

        // The recycle bin is never mirrored locally, so offline it is simply empty.
        if !online {
            return;
        }

        self.request(
            gql::GET_DELETED_MEDIA,
            json!({}),
            cx,
            move |this, result, _| {
                let Some(screen) = this.screen_by_serial(serial) else {
                    return;
                };

                screen.fetching = false;

                if let Ok(data) = result
                    && let Some(items) = data["getDeletedMedia"].as_array()
                {
                    screen.detached = items.iter().filter_map(Media::from_value).collect();
                }
            },
        );
    }

    /// Recommendations are server-side only — there is nothing cached to fall back on — so
    /// offline this waits; reconnect fills them in.
    pub fn fetch_recommendations(&mut self, cx: &mut Context<Self>) {
        if !self.online || self.user.id.is_empty() || self.recommendations_fetching {
            return;
        }

        self.recommendations_fetching = true;
        cx.notify();

        let token = self.settings.listenbrainz_token.clone();

        self.request(
            gql::GET_RECOMMENDATIONS,
            json!({
                "listenBrainzToken": if token.is_empty() { Value::Null } else { json!(token) },
                "limit": 12
            }),
            cx,
            |this, result, cx| {
                this.recommendations_fetching = false;

                match result {
                    Ok(data) => {
                        if let Ok(found) =
                            serde_json::from_value(data["getRecommendations"].clone())
                        {
                            this.recommendations = found;
                        }
                    }
                    // Offline is already shown app-wide; anything else (a gateway timeout,
                    // a resolver error) would otherwise just leave the view silently empty.
                    Err(err) if !err.is_unreachable() => {
                        eprintln!("getRecommendations failed: {}", err.message());
                        this.toast(ToastKind::Error, "Couldn't load recommendations", cx);
                    }
                    Err(_) => {}
                }
            },
        );
    }

    /// `offset == 0` starts a new search; anything else pages the current one.
    pub fn search_media(&mut self, query: String, offset: usize, cx: &mut Context<Self>) {
        if query.is_empty() {
            self.search = SearchState::default();
            cx.notify();
            return;
        }

        if offset == 0 {
            // Offline search is whatever the mirror matched by name.
            self.search.ids = self
                .db
                .media
                .values()
                .filter(|m| m.name == query && (self.settings.show_adult || !m.is_adult()))
                .map(|m| m.id.clone())
                .collect();
            self.search.ended = false;
        }

        self.search.query = query.clone();

        if !self.online {
            self.search.fetching = false;
            cx.notify();
            return;
        }

        self.search.fetching = true;
        cx.notify();

        self.request(
            gql::SEARCH,
            json!({
                "query": query,
                "limit": PAGE_SIZE,
                "offset": offset,
                "adult": self.settings.show_adult
            }),
            cx,
            move |this, result, cx| {
                // A newer search replaced this one while it was in the air.
                if this.search.query != query {
                    return;
                }

                this.search.fetching = false;

                if let Ok(data) = result
                    && let Some(items) = data["search"].as_array()
                {
                    let before = this.search.ids.len();

                    for item in items {
                        if let Some(media) = this.merge_media(item, cx)
                            && !this.search.ids.contains(&media.id)
                        {
                            this.search.ids.push(media.id);
                        }
                    }

                    // Nothing new means the results are exhausted; stop the pager there.
                    this.search.ended = this.search.ids.len() == before;
                } else {
                    this.search.ended = true;
                }
            },
        );
    }

    pub fn search_more(&mut self, cx: &mut Context<Self>) {
        if self.search.fetching
            || self.search.ended
            || self.search.query.is_empty()
            || self.search.ids.is_empty()
        {
            return;
        }

        self.search_media(self.search.query.clone(), self.search.ids.len(), cx);
    }
}
