//! Playback: what `createPlayer()` and the source-loading effect in `AppMain.svelte` did.

use std::path::Path;
use std::time::{Duration, Instant};

use gpui_kit::{AppContext as _, Context};
use serde_json::{Value, json};

use super::{Store, ToastKind};
use crate::api::request_url;

/// The API signs `/files` redirects for an hour; refresh a little before that.
const SIGNED_SOURCE_TTL: Duration = Duration::from_secs(50 * 60);
use crate::model::{Media, RemoteCommand};
use crate::now_playing::{NowPlaying, NowPlayingInfo};
use crate::player::{ItemStatus, TimeControl, VideoFrame};
use crate::util::{Cue, local_path, parse_vtt, server_rel_path, shuffle};

const TICK_PLAYING: Duration = Duration::from_millis(200);
const TICK_IDLE: Duration = Duration::from_millis(500);

// Buffering only earns a toast once it drags on, so brief hiccups stay quiet.
const STALL_TOAST_AFTER: Duration = Duration::from_secs(5);

pub struct PlayerState {
    pub current_time: f64,
    pub duration: f64,
    pub volume: f32,
    pub muted: bool,
    pub rate: f32,
    /// What the user asked for — the transport button mirrors this, not the decoder state.
    pub playing: bool,
    pub loaded: bool,
    pub has_source: bool,
    // Playback-resilience state: where we were before a stall/error, whether the item is in
    // an error state, and a position to restore after a recovery reload.
    last_time: f64,
    errored: bool,
    pending_seek: Option<f64>,
    waiting_since: Option<Instant>,
    stall_reported: bool,
    // Listening time towards counting a play.
    accumulated: f64,
    added_play: bool,
    last_tick: Option<Instant>,
}

impl PlayerState {
    pub fn new(volume: f32) -> Self {
        Self {
            current_time: 0.0,
            duration: 0.0,
            volume,
            muted: false,
            rate: 1.0,
            playing: false,
            loaded: false,
            has_source: false,
            last_time: 0.0,
            errored: false,
            pending_seek: None,
            waiting_since: None,
            stall_reported: false,
            accumulated: 0.0,
            added_play: false,
            last_tick: None,
        }
    }
}

impl Store {
    pub(super) fn start_ticker(&mut self, cx: &mut Context<Self>) {
        let task = cx.spawn(async move |this, cx| {
            loop {
                let Ok(delay) = this.update(cx, |this, cx| {
                    this.tick(cx);

                    if this.player_state.playing || this.has_active_transfer() {
                        TICK_PLAYING
                    } else {
                        TICK_IDLE
                    }
                }) else {
                    break;
                };

                cx.background_executor().timer(delay).await;
            }
        });

        self._tasks.push(task);
    }

    fn tick(&mut self, cx: &mut Context<Self>) {
        let mut changed = self.tick_transfers(cx);

        if self.player_state.has_source {
            changed |= self.tick_player(cx);
        }

        self.push_remote_status();

        // A video on screen should not be cut short by the display going to sleep.
        self.wake_lock.set(
            self.player_state.has_source
                && self.player_state.playing
                && self.current_media.media_type == crate::model::media_type::VIDEO_TRACK,
        );

        if changed {
            cx.notify();
        }
    }

    fn tick_player(&mut self, cx: &mut Context<Self>) -> bool {
        let status = self.player.status();
        let control = self.player.time_control();
        let time = self.player.current_time();
        let duration = self.player.duration();
        let now = Instant::now();
        let elapsed = self
            .player_state
            .last_tick
            .replace(now)
            .map(|last| now.duration_since(last).as_secs_f64())
            .unwrap_or(0.0);

        let mut changed = false;
        let state = &mut self.player_state;

        // The equivalent of `loadeddata`.
        if status == ItemStatus::Ready && !state.loaded {
            state.loaded = true;
            state.accumulated = 0.0;
            state.added_play = false;
            state.errored = false;
            changed = true;

            // Restore the playhead after a recovery reload.
            if let Some(seek) = state.pending_seek.take() {
                self.player.seek(seek);
            }

            if state.playing {
                self.player.play();
            }
        }

        // Hard error (network drop, decode failure, unsupported source). The item is now
        // stuck — surface it and let the user resume via the bar or play.
        if status == ItemStatus::Failed && !self.player_state.errored {
            self.player_state.errored = true;
            self.player_state.waiting_since = None;
            self.toast(
                ToastKind::Error,
                "Playback issue — click the progress bar or press play to resume",
                cx,
            );
            return true;
        }

        let state = &mut self.player_state;

        if (state.duration - duration).abs() > 0.01 {
            state.duration = duration;
            changed = true;
        }

        if (state.current_time - time).abs() > 0.05 {
            state.current_time = time;
            changed = true;
        }

        match control {
            TimeControl::Playing => {
                state.waiting_since = None;
                state.stall_reported = false;
                state.last_time = time;
                state.accumulated += elapsed;

                if state.errored {
                    state.errored = false;
                    self.toast(ToastKind::Success, "Playback resumed", cx);
                }
            }
            // Buffering: playback stopped waiting for data.
            TimeControl::Waiting if state.playing && !state.errored => {
                let since = *state.waiting_since.get_or_insert(now);

                if !state.stall_reported && since.elapsed() >= STALL_TOAST_AFTER {
                    state.stall_reported = true;
                    self.toast(
                        ToastKind::Error,
                        "Playback stalled — click the progress bar or press play to resume",
                        cx,
                    );
                }
            }
            _ => state.waiting_since = None,
        }

        // A play counts after a minute, or 40% of a short track.
        let state = &mut self.player_state;
        if !state.added_play
            && state.duration > 0.0
            && (state.accumulated > 60.0 || state.accumulated > state.duration * 0.4)
        {
            state.added_play = true;
            state.accumulated = 0.0;

            let id = self.current_media.id.clone();
            self.add_play(&id, cx);
        }

        // Ran off the end: AVPlayer pauses itself at the item's end time.
        let state = &mut self.player_state;
        if state.playing
            && state.loaded
            && state.duration > 0.0
            && control == TimeControl::Paused
            && time >= state.duration - 0.35
        {
            // Repeat-one: replay the same track instead of advancing the queue.
            if self.repeat == 2 {
                state.accumulated = 0.0;
                state.added_play = false;
                self.player.seek(0.0);
                self.player.play();
            } else if !self.next_media(cx) {
                self.player_state.playing = false;
            }

            changed = true;
        }

        changed
    }

    // ------------------------------------------------------------- transport

    pub fn toggle_play(&mut self, cx: &mut Context<Self>) {
        if !self.player_state.has_source {
            return;
        }

        // If the stream errored out (e.g. the network blipped), a plain play won't restart
        // it — reload and resume in place.
        if self.player_state.errored {
            self.player_state.playing = true;
            let at = self.player_state.last_time;
            self.recover(at, cx);
            cx.notify();
            return;
        }

        self.player_state.playing = !self.player_state.playing;

        if self.player_state.playing {
            self.player.play();
        } else {
            self.player.pause();
        }

        cx.notify();
    }

    /// Reload the current source and resume at `time`. This is how playback recovers from a
    /// network drop or decode error — a failed item never resumes on its own.
    fn recover(&mut self, time: f64, cx: &mut Context<Self>) {
        let media = self.current_media.clone();
        self.load_source(&media, cx);
        self.player_state.pending_seek = Some(time);
        self.player_state.errored = false;
    }

    pub fn seek(&mut self, time: f64, cx: &mut Context<Self>) {
        if !self.player_state.has_source {
            return;
        }

        let time = time.clamp(0.0, self.player_state.duration.max(0.0));

        // If the stream errored, a plain seek is a no-op — reload the source and resume at
        // the requested position instead.
        if self.player_state.errored {
            self.recover(time, cx);
        } else {
            self.player.seek(time);
            self.player_state.current_time = time;
        }

        cx.notify();
    }

    pub fn set_volume(&mut self, volume: f32, cx: &mut Context<Self>) {
        let volume = volume.clamp(0.0, 1.0);
        self.player.set_volume(volume);
        self.player_state.volume = volume;
        cx.notify();
    }

    pub fn toggle_mute(&mut self, cx: &mut Context<Self>) {
        self.player_state.muted = !self.player_state.muted;
        self.player.set_muted(self.player_state.muted);
        cx.notify();
    }

    pub fn set_rate(&mut self, rate: f32, cx: &mut Context<Self>) {
        self.player_state.rate = rate;
        self.player.set_rate(rate, self.player_state.playing);
        cx.notify();
    }

    pub fn toggle_shuffle(&mut self, cx: &mut Context<Self>) {
        self.shuffle = !self.shuffle;

        // Turning it on snapshots the current queue into a shuffled order (current track
        // first); turning it off returns playback to the natural list order.
        self.shuffle_order = if self.shuffle {
            self.build_shuffle_order()
        } else {
            Vec::new()
        };

        cx.notify();
    }

    pub fn cycle_repeat(&mut self, cx: &mut Context<Self>) {
        self.repeat = (self.repeat + 1) % 3;
        cx.notify();
    }

    fn queue_ids(&self) -> Vec<String> {
        self.screen_items().iter().map(|m| m.id.clone()).collect()
    }

    // Keeps the current track first so enabling shuffle mid-playback doesn't jump away from
    // what's playing.
    fn build_shuffle_order(&self) -> Vec<String> {
        let current = &self.current_media.id;
        let mut ids: Vec<String> = self
            .queue_ids()
            .into_iter()
            .filter(|id| id != current)
            .collect();

        shuffle(&mut ids);

        if !current.is_empty() {
            ids.insert(0, current.clone());
        }

        ids
    }

    fn play_order(&mut self) -> Vec<String> {
        let queue = self.queue_ids();

        if !self.shuffle {
            return queue;
        }

        // Rebuild a stale shuffle order (the queue grew via paging, or the current track
        // fell out of it) so newly-loaded items are included and we never lose our place.
        if self.shuffle_order.len() != queue.len()
            || !self.shuffle_order.contains(&self.current_media.id)
        {
            self.shuffle_order = self.build_shuffle_order();
        }

        self.shuffle_order.clone()
    }

    /// Returns false when there was nothing to advance to.
    pub fn next_media(&mut self, cx: &mut Context<Self>) -> bool {
        let order = self.play_order();
        let position = order.iter().position(|id| *id == self.current_media.id);

        // Wrap to the start only when repeating the whole queue; otherwise stop at the end.
        let mut next = position.map(|p| p + 1).unwrap_or(0);
        if next >= order.len() && self.repeat == 1 {
            next = 0;
        }

        match order.get(next).cloned() {
            Some(id) => {
                self.get_media(&id, true, false, cx);
                true
            }
            None => false,
        }
    }

    pub fn prev_media(&mut self, cx: &mut Context<Self>) {
        let order = self.play_order();
        let Some(position) = order.iter().position(|id| *id == self.current_media.id) else {
            return;
        };

        // Wrap to the end only when repeating the whole queue.
        let prev = match position.checked_sub(1) {
            Some(prev) => Some(prev),
            None if self.repeat == 1 => order.len().checked_sub(1),
            None => None,
        };

        if let Some(id) = prev.and_then(|p| order.get(p)).cloned() {
            self.get_media(&id, true, false, cx);
        }
    }

    // ---------------------------------------------------------------- source

    /// Make `media` the current item. The source is only (re)loaded when the item actually
    /// changes — a refresh of the same item just updates what the controls show.
    pub fn set_current(&mut self, media: Media, cx: &mut Context<Self>) {
        let changed = self.last_source_id != media.id;
        self.current_media = media.clone();

        if changed {
            self.last_source_id = media.id.clone();
            self.load_source(&media, cx);

            // Make sure the cover is on disk for the system's Now Playing display.
            if let Some(url) = media.artwork.first() {
                self.artwork(url, 512, cx);
            }
        }

        cx.notify();
    }

    /// Play an item now (a row click, a remote command).
    pub fn play_media(&mut self, media_id: &str, cx: &mut Context<Self>) {
        self.player_state.playing = true;
        self.get_media(media_id, true, false, cx);
    }

    /// Where an item's media can be read from, and whether that is a file on disk: the
    /// downloaded copy when there is one, otherwise the stream. Empty when it has neither.
    pub fn media_source(&mut self, media: &Media, cx: &mut Context<Self>) -> (String, bool) {
        let local = self.resolve_local_media(&media.id, cx);
        let remote = media.meta_str("location");

        if !local.is_empty() {
            (local, true)
        } else if let Some(path) = local_path(&remote) {
            (path, true)
        } else if remote.is_empty() {
            (String::new(), false)
        } else {
            let url = request_url(&remote);
            (self.signed_source(&url).unwrap_or(url), false)
        }
    }

    /// The presigned URL a private-bucket stream URL redirects to, while it is still valid.
    fn signed_source(&self, url: &str) -> Option<String> {
        self.signed_sources
            .get(url)
            .filter(|(_, at)| at.elapsed() < SIGNED_SOURCE_TTL)
            .map(|(signed, _)| signed.clone())
    }

    /// The player and ffmpeg can't send the session cookie, so a stream on the API's
    /// authenticated `/files` route is first swapped for the presigned URL it redirects to,
    /// then the item is loaded again. True while that is in flight.
    fn sign_source(&mut self, media: &Media, cx: &mut Context<Self>) -> bool {
        let remote = media.meta_str("location");
        if remote.is_empty() || local_path(&remote).is_some() {
            return false;
        }

        let url = request_url(&remote);
        if self.signed_source(&url).is_some() || !self.api.needs_auth(&url) {
            return false;
        }

        let api = self.api.clone();
        let media_id = media.id.clone();
        let resolve = {
            let url = url.clone();
            cx.background_spawn(async move { api.resolve_storage_url(&url) })
        };

        cx.spawn(async move |this, cx| {
            let result = resolve.await;

            this.update(cx, |this, cx| {
                if this.current_media.id != media_id {
                    return;
                }

                match result {
                    Ok(signed) => {
                        this.signed_sources.insert(url, (signed, Instant::now()));
                        // `recover()` queues its resume point before this lands; keep it.
                        let seek = this.player_state.pending_seek;
                        let media = this.current_media.clone();
                        this.load_source(&media, cx);
                        this.player_state.pending_seek = seek;
                    }
                    Err(err) => {
                        this.note_result(&Err(err), cx);
                        this.player_state.errored = true;
                    }
                }

                cx.notify();
            })
            .ok();
        })
        .detach();

        true
    }

    fn load_source(&mut self, media: &Media, cx: &mut Context<Self>) {
        // Play the downloaded copy from disk when there is one, otherwise stream it.
        let (source, is_file) = self.media_source(media, cx);

        if !is_file && self.sign_source(media, cx) {
            self.player.clear();
            self.player_state.has_source = false;
            self.player_state.loaded = false;
            return;
        }

        let state = &mut self.player_state;
        state.loaded = false;
        state.errored = false;
        state.pending_seek = None;
        state.waiting_since = None;
        state.stall_reported = false;
        state.current_time = 0.0;
        state.duration = 0.0;
        state.last_time = 0.0;
        state.accumulated = 0.0;
        state.added_play = false;
        state.last_tick = None;

        state.has_source = !source.is_empty() && self.player.set_source(&source, is_file);

        if !state.has_source {
            self.player.clear();
        }

        self.reset_scrub_thumbs(&media.id, &source, is_file, cx);

        self.load_subtitles(media, cx);
    }

    pub(super) fn stop_playback(&mut self, cx: &mut Context<Self>) {
        self.player.pause();
        self.player.clear();
        self.player_state.playing = false;
        self.player_state.has_source = false;
        self.player_state.loaded = false;
        self.player_state.current_time = 0.0;
        self.player_state.duration = 0.0;
        self.current_media = Media::default();
        self.last_source_id.clear();
        self.subtitles.clear();
        self.reset_scrub_thumbs("", "", false, cx);
        cx.notify();
    }

    // Subtitles are WebVTT files in the bucket, named `<name>_<lang>.vtt`. The cues are
    // fetched once per item and drawn over the video by the player view.
    fn load_subtitles(&mut self, media: &Media, cx: &mut Context<Self>) {
        self.subtitles.clear();

        let uri = media.meta_str("subtitle");
        if uri.is_empty() {
            return;
        }

        let api = self.api.clone();
        let media_id = media.id.clone();
        let fetch = cx.background_spawn(async move { api.get_text(&request_url(&uri)) });

        cx.spawn(async move |this, cx| {
            let Ok(text) = fetch.await else { return };

            this.update(cx, |this, cx| {
                if this.current_media.id == media_id {
                    this.subtitles = parse_vtt(&text);
                    cx.notify();
                }
            })
            .ok();
        })
        .detach();
    }

    /// The cue to show at the current position, if any.
    pub fn subtitle_at(&self, time: f64) -> Option<&Cue> {
        self.subtitles
            .iter()
            .find(|cue| cue.start <= time && time < cue.end)
    }

    pub fn video_frame(&mut self) -> Option<VideoFrame> {
        if !self.player_state.has_source {
            return None;
        }

        self.player.video_frame()
    }

    /// The video frame currently on screen, for the "Screenshot" context-menu item.
    pub fn video_snapshot(&mut self) -> Option<image::RgbImage> {
        if !self.player_state.has_source {
            return None;
        }

        self.player.snapshot()
    }

    // Work out what a track should play from, and repair its local flag on the way. Run on
    // every play so a file that is already on disk but not flagged — copied in by hand, or
    // downloaded before the media directory moved — is found and played from disk, while a
    // flag pointing at a file that has since gone is cleared so the item stops claiming to
    // be downloaded. Returns the on-disk path, or "" when the remote URL should be used.
    fn resolve_local_media(&mut self, media_id: &str, cx: &mut Context<Self>) -> String {
        let Some(media) = self.db.get(media_id).cloned() else {
            return String::new();
        };

        let root = self.settings.media_dir.clone();
        if root.is_empty() {
            return String::new();
        }

        let rel = server_rel_path(
            &media.meta_str("location"),
            &self.settings.storage_prefix,
            &self.settings.storage_url,
        );

        // A path already stored for this item wins while it still resolves; otherwise fall
        // back to where a download of this item would have put the file.
        let candidates = [
            local_path(&media.local_location).unwrap_or_default(),
            if rel.is_empty() {
                String::new()
            } else {
                Path::new(&root).join(&rel).to_string_lossy().into_owned()
            },
        ];

        let found = candidates
            .into_iter()
            .find(|candidate| !candidate.is_empty() && Path::new(candidate).is_file())
            .unwrap_or_default();

        // Only write to the mirror when the flag actually disagrees with what is on disk.
        if media.local_location != found {
            let mut media = media;
            media.local_location = found.clone();
            self.put_media(media, cx);
        }

        found
    }

    /// File > Open: play a file straight from disk without adding it to the library.
    pub fn open_local_file(&mut self, media: Media, cx: &mut Context<Self>) {
        self.db
            .local
            .entry(media.id.clone())
            .or_insert(media.clone());
        self.db.mark_dirty();
        self.player_state.playing = true;
        self.set_current(media, cx);
    }

    // ---------------------------------------------------------------- remote

    pub(super) fn start_remote(&mut self, cx: &mut Context<Self>) {
        // One queue for every outside controller: phones on the LAN and the system's media
        // keys / Control Center send the same commands.
        let (sender, commands) = async_channel::unbounded();

        self.remote = crate::remote::Remote::start(sender.clone());
        self.now_playing = Some(NowPlaying::start(sender));

        let task = cx.spawn(async move |this, cx| {
            while let Ok(command) = commands.recv().await {
                if this
                    .update(cx, |this, cx| this.handle_remote(command, cx))
                    .is_err()
                {
                    break;
                }
            }
        });

        self._tasks.push(task);
    }

    fn handle_remote(&mut self, command: RemoteCommand, cx: &mut Context<Self>) {
        match command {
            RemoteCommand::PlayMedia { media_id } => self.play_media(&media_id, cx),
            RemoteCommand::PlayPause => self.toggle_play(cx),
            RemoteCommand::Play if !self.player_state.playing => self.toggle_play(cx),
            RemoteCommand::Pause if self.player_state.playing => self.toggle_play(cx),
            RemoteCommand::Play | RemoteCommand::Pause => {}
            RemoteCommand::Next => {
                self.next_media(cx);
            }
            RemoteCommand::Prev => self.prev_media(cx),
            RemoteCommand::Seek { time } => self.seek(time, cx),
            RemoteCommand::SetVolume { value } => self.set_volume(value as f32, cx),
            // Forget what was last sent so the next tick re-broadcasts the full status.
            RemoteCommand::GetStatus => self.last_remote_status.clear(),
        }
    }

    pub fn remote_address(&self) -> String {
        self.remote
            .as_ref()
            .map(|remote| remote.address())
            .unwrap_or_default()
    }

    // Mirror the current playback state to any connected remotes, whenever it changes.
    // Keep Control Center / the lock screen in step. The system advances the elapsed time
    // by itself, so this only republishes when something it cannot predict changes: the
    // track, play/pause, speed, duration, the artwork arriving, or a seek.
    fn push_now_playing(&mut self) {
        let Some(now_playing) = &self.now_playing else {
            return;
        };

        let media = &self.current_media;
        let state = &self.player_state;

        if media.id.is_empty() || !state.has_source {
            if self.now_playing_shown.take().is_some() {
                now_playing.clear();
            }
            return;
        }

        let artwork = media
            .artwork
            .first()
            .map(|url| super::artwork::disk_path(url))
            .filter(|path| path.is_file());

        let info = NowPlayingInfo {
            title: media.name.clone(),
            artist: media.meta_str("artist"),
            album: media.meta_str("album"),
            duration: state.duration,
            elapsed: state.current_time,
            rate: state.rate,
            playing: state.playing,
            artwork,
        };

        let unchanged = self.now_playing_shown.as_ref().is_some_and(|(shown, at)| {
            // Where the system believes the playhead is by now.
            let expected = if shown.playing {
                shown.elapsed + at.elapsed().as_secs_f64() * shown.rate as f64
            } else {
                shown.elapsed
            };

            NowPlayingInfo {
                elapsed: shown.elapsed,
                ..info.clone()
            } == *shown
                && (expected - info.elapsed).abs() < 2.0
        });

        if !unchanged {
            now_playing.update(&info);
            self.now_playing_shown = Some((info, Instant::now()));
        }
    }

    fn push_remote_status(&mut self) {
        self.push_now_playing();

        let Some(remote) = &self.remote else { return };

        let media = &self.current_media;
        let artwork = match media.meta("artwork") {
            Some(Value::Array(list)) => list.first().and_then(|v| v.as_str()).map(str::to_string),
            Some(Value::String(single)) => Some(single.clone()),
            _ => None,
        }
        .or_else(|| media.artwork.first().cloned())
        .unwrap_or_default();

        let status = json!({
            "type": "status",
            "media": if media.id.is_empty() { Value::Null } else { json!({
                "_id": media.id,
                "name": media.name,
                "artist": media.meta_str("artist"),
                "album": media.meta_str("album"),
                "artwork": artwork
            }) },
            "isPlaying": self.player_state.playing,
            "currentTime": self.player_state.current_time,
            "duration": self.player_state.duration,
            "volume": self.player_state.volume
        })
        .to_string();

        if status != self.last_remote_status {
            remote.broadcast(&status);
            self.last_remote_status = status;
        }
    }
}
