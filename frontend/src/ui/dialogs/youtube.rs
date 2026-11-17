//! "Add Youtube Video or Playlist" (`AppYoutubeDialog.svelte`): look a link up with yt-dlp,
//! choose a format, and download into the local media directory. Each finished file goes
//! straight into the library.

use std::collections::{HashMap, HashSet};

use gpui_kit::assets::IconName;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::checkbox::Checkbox;
use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::component::progress::Progress;
use gpui_kit::component::radio::{Radio, RadioGroup};
use gpui_kit::component::spinner::Spinner;
use gpui_kit::component::{
    Disableable as _, Selectable as _, Sizable as _, WindowExt as _, h_flex, v_flex,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    App, AppContext as _, Context, Entity, Global, InteractiveElement as _, IntoElement,
    ParentElement as _, PathPromptOptions, Render, SharedString, StatefulInteractiveElement as _,
    Styled as _, Subscription, Window, div, px, rgba,
};
use serde_json::json;

use super::{Choice, open_preferences};
use crate::assets;
use crate::settings::{Proxies, ProxySettings};
use crate::store::{Store, ToastKind};
use crate::ui::{artwork, icon_button, palette};
use crate::util::{new_id, plural};
use crate::ytdlp::{DownloadJob, FormatOptions, PlaylistRef, ProbeResult, YtDlp, cancel_download};

const VIDEO_CONTAINERS: &[(&str, &str)] = &[("MP4", "mp4"), ("MKV", "mkv"), ("WebM", "webm")];
const AUDIO_CONTAINERS: &[(&str, &str)] = &[
    ("M4A", "m4a"),
    ("MP3", "mp3"),
    ("Opus", "opus"),
    ("FLAC", "flac"),
    ("WAV", "wav"),
];
const VIDEO_QUALITIES: &[(&str, &str)] = &[
    ("Best Available", "best"),
    ("2160p (4K)", "2160"),
    ("1440p (2K)", "1440"),
    ("1080p (Full HD)", "1080"),
    ("720p (HD)", "720"),
    ("480p", "480"),
    ("360p", "360"),
];
const AUDIO_QUALITIES: &[(&str, &str)] = &[
    ("Best", "best"),
    ("320 kbps", "320"),
    ("256 kbps", "256"),
    ("192 kbps", "192"),
    ("128 kbps", "128"),
];
const VIDEO_CODECS: &[(&str, &str)] = &[
    ("Any (Best)", "any"),
    ("H.264", "h264"),
    ("H.265 (HEVC)", "h265"),
    ("VP9", "vp9"),
    ("AV1", "av1"),
];
const AUDIO_CODECS: &[(&str, &str)] = &[
    ("Any (Best)", "any"),
    ("AAC (M4A)", "aac"),
    ("Opus", "opus"),
];

// YouTube only serves H.264 up to 1080p.
const H264_MAX: u32 = 1080;

const PRESETS: &[(&str, [&str; 5])] = &[
    ("Max Compatibility", ["video", "mp4", "1080", "h264", "aac"]),
    ("Best Quality", ["video", "mkv", "best", "any", "any"]),
    ("Small File", ["video", "mp4", "720", "h264", "aac"]),
    ("Audio Only (M4A)", ["audio", "m4a", "best", "any", "any"]),
    ("Audio Only (MP3)", ["audio", "mp3", "320", "any", "any"]),
];

fn preset(index: usize) -> FormatOptions {
    let [mode, container, quality, video_codec, audio_codec] = PRESETS[index].1;

    FormatOptions {
        mode: mode.to_string(),
        container: container.to_string(),
        quality: quality.to_string(),
        video_codec: video_codec.to_string(),
        audio_codec: audio_codec.to_string(),
    }
}

fn has(options: &[(&str, &str)], value: &str) -> bool {
    options.iter().any(|(_, v)| *v == value)
}

fn is_url(text: &str) -> bool {
    let text = text.trim();
    (text.starts_with("http://") || text.starts_with("https://"))
        && !text.contains(char::is_whitespace)
}

fn format_duration(seconds: f64) -> String {
    if seconds <= 0. {
        return String::new();
    }

    let total = seconds as u64;
    let (hours, minutes, secs) = (total / 3600, (total / 60) % 60, total % 60);

    if hours > 0 {
        format!("{hours}:{minutes:02}:{secs:02}")
    } else {
        format!("{minutes}:{secs:02}")
    }
}

fn format_views(views: u64) -> String {
    match views {
        0..=999 => views.to_string(),
        1_000..=999_999 => format!("{:.1}K", views as f64 / 1e3),
        1_000_000..=999_999_999 => format!("{:.1}M", views as f64 / 1e6),
        _ => format!("{:.1}B", views as f64 / 1e9),
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Status {
    Queued,
    Downloading,
    Processing,
    Done,
    Failed,
    Cancelled,
}

struct QueueItem {
    title: String,
    thumbnail: String,
    status: Status,
    progress: f32,
    error: String,
    request: DownloadJob,
}

/// The manual proxy configuration's inputs, laid out like a browser's connection settings.
struct ProxyInputs {
    http_host: Entity<InputState>,
    http_port: Entity<InputState>,
    https_host: Entity<InputState>,
    https_port: Entity<InputState>,
    socks_host: Entity<InputState>,
    socks_port: Entity<InputState>,
    https_same: bool,
    socks_v5: bool,
}

impl ProxyInputs {
    fn new(saved: &ProxySettings, window: &mut Window, cx: &mut Context<YoutubeDialog>) -> Self {
        let host = |value: &str, window: &mut Window, cx: &mut Context<YoutubeDialog>| {
            let value = value.to_string();
            cx.new(|cx| {
                InputState::new(window, cx)
                    .placeholder("host or user:password@host")
                    .default_value(value)
            })
        };
        let port =
            |value: u16, default: &str, window: &mut Window, cx: &mut Context<YoutubeDialog>| {
                let value = if value == 0 {
                    String::new()
                } else {
                    value.to_string()
                };
                let default = default.to_string();
                cx.new(|cx| {
                    InputState::new(window, cx)
                        .placeholder(default)
                        .pattern(regex::Regex::new(r"^\d{0,5}$").expect("valid regex"))
                        .default_value(value)
                })
            };

        // The greyed HTTPS row starts out showing the HTTP proxy it stands in for.
        let (https_host, https_port) = if saved.https_same {
            (&saved.http_host, saved.http_port)
        } else {
            (&saved.https_host, saved.https_port)
        };

        Self {
            http_host: host(&saved.http_host, window, cx),
            http_port: port(saved.http_port, "8080", window, cx),
            https_host: host(https_host, window, cx),
            https_port: port(https_port, "8080", window, cx),
            socks_host: host(&saved.socks_host, window, cx),
            socks_port: port(saved.socks_port, "1080", window, cx),
            https_same: saved.https_same,
            socks_v5: saved.socks_v5,
        }
    }

    fn inputs(&self) -> [&Entity<InputState>; 6] {
        [
            &self.http_host,
            &self.http_port,
            &self.https_host,
            &self.https_port,
            &self.socks_host,
            &self.socks_port,
        ]
    }

    fn settings(&self, cx: &App) -> ProxySettings {
        let text = |input: &Entity<InputState>| input.read(cx).value().trim().to_string();
        let port = |input: &Entity<InputState>| text(input).parse::<u16>().unwrap_or(0);

        ProxySettings {
            http_host: text(&self.http_host),
            http_port: port(&self.http_port),
            https_same: self.https_same,
            https_host: text(&self.https_host),
            https_port: port(&self.https_port),
            socks_host: text(&self.socks_host),
            socks_port: port(&self.socks_port),
            socks_v5: self.socks_v5,
        }
    }

    /// While "Also use this proxy for HTTPS" is on, the greyed HTTPS row shows the HTTP one.
    fn mirror_https(&self, window: &mut Window, cx: &mut App) {
        if !self.https_same {
            return;
        }

        for (from, to) in [
            (&self.http_host, &self.https_host),
            (&self.http_port, &self.https_port),
        ] {
            let value = from.read(cx).value().to_string();
            if to.read(cx).value() != value.as_str() {
                to.update(cx, |input, cx| input.set_value(value, window, cx));
            }
        }
    }
}

struct Handle(Entity<YoutubeDialog>);

impl Global for Handle {}

/// The dialog's view outlives the dialog, so a queue keeps downloading while it is closed.
pub fn open(store: &Entity<Store>, window: &mut Window, cx: &mut App) {
    let view = match cx.try_global::<Handle>() {
        Some(handle) => handle.0.clone(),
        None => {
            let view = cx.new(|cx| YoutubeDialog::new(store.clone(), window, cx));
            cx.set_global(Handle(view.clone()));
            view
        }
    };

    view.update(cx, |view, cx| view.opened(window, cx));

    window.open_dialog(cx, move |dialog, _, _| {
        dialog
            .title("Add New Download")
            .w(px(680.))
            .child(view.clone())
    });
}

/// For the UI driver: look a link up as if it had been typed, or (with no link) press
/// Download on what the last lookup found.
#[cfg(feature = "ui-driver")]
pub fn drive(url: &str, window: &mut Window, cx: &mut App) {
    let Some(view) = cx.try_global::<Handle>().map(|handle| handle.0.clone()) else {
        return;
    };

    view.update(cx, |view, cx| {
        if url.is_empty() {
            view.start_download(window, cx);
        } else {
            view.url
                .update(cx, |input, cx| input.set_value(url.to_string(), window, cx));
            view.probe(url.to_string(), false, false, cx);
        }
    });
}

pub struct YoutubeDialog {
    store: Entity<Store>,
    url: Entity<InputState>,
    file_name: Entity<InputState>,
    proxy: ProxyInputs,
    use_proxy: bool,
    probing: bool,
    probe_error: String,
    probe_token: u64,
    info: Option<ProbeResult>,
    // Set when a URL carrying both a video and a playlist was narrowed to the one video.
    single_from_playlist: bool,
    selected: HashSet<String>,
    options: FormatOptions,
    container: Choice,
    quality: Choice,
    video_codec: Choice,
    audio_codec: Choice,
    presets: Choice,
    folder: String,
    queue: Vec<QueueItem>,
    running: bool,
    // Input values can only be set with a window in hand, so async results park here
    // until the next render.
    pending_title: Option<String>,
    pending_clear_url: bool,
    _subscriptions: Vec<Subscription>,
    _choice_subscriptions: Vec<Subscription>,
}

impl YoutubeDialog {
    fn new(store: Entity<Store>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let options = store
            .read(cx)
            .settings
            .youtube_format
            .clone()
            .unwrap_or_else(|| preset(0));

        let url = cx.new(|cx| InputState::new(window, cx).placeholder("https://"));

        let settings = &store.read(cx).settings;
        let use_proxy = settings.youtube_proxy_enabled;
        let saved_proxy = settings.youtube_proxy.clone();
        let proxy = ProxyInputs::new(&saved_proxy, window, cx);

        let mut _subscriptions =
            vec![
                cx.subscribe_in(&url, window, |this, _, event: &InputEvent, _, cx| {
                    if matches!(event, InputEvent::PressEnter { .. }) {
                        let url = this.url.read(cx).value().to_string();
                        this.probe(url, false, false, cx);
                    }
                }),
            ];

        for input in proxy.inputs() {
            _subscriptions.push(cx.subscribe_in(
                input,
                window,
                |this, _, event: &InputEvent, window, cx| match event {
                    InputEvent::Change => {
                        this.proxy.mirror_https(window, cx);
                        cx.notify();
                    }
                    InputEvent::Blur | InputEvent::PressEnter { .. } => this.save_proxy(cx),
                    _ => {}
                },
            ));
        }

        let mut this = Self {
            store,
            url,
            file_name: cx.new(|cx| InputState::new(window, cx)),
            proxy,
            use_proxy,
            probing: false,
            probe_error: String::new(),
            probe_token: 0,
            info: None,
            single_from_playlist: false,
            selected: HashSet::new(),
            container: Choice::new(VIDEO_CONTAINERS, "", window, cx),
            quality: Choice::new(VIDEO_QUALITIES, "", window, cx),
            video_codec: Choice::new(VIDEO_CODECS, "", window, cx),
            audio_codec: Choice::new(AUDIO_CODECS, "", window, cx),
            presets: Choice::new(&[], "", window, cx),
            options,
            folder: String::new(),
            queue: Vec::new(),
            running: false,
            pending_title: None,
            pending_clear_url: false,
            _subscriptions,
            _choice_subscriptions: Vec::new(),
        };

        this.normalize(cx);
        this.rebuild_choices(window, cx);
        this
    }

    // Opening the dialog with a link on the clipboard skips the paste step entirely.
    fn opened(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let empty = self.url.read(cx).value().is_empty();

        if empty && !self.probing && YtDlp::status(cx).state == "ready" {
            self.paste_from_clipboard(true, window, cx);
        }
    }

    // Keep the format choices consistent: WebM can only hold VP9/AV1 + Opus, H.264 tops out
    // at 1080p, and without ffmpeg nothing can be converted.
    fn normalize(&mut self, cx: &App) {
        let status = YtDlp::status(cx);
        let options = &mut self.options;

        if options.mode == "video" {
            if !has(VIDEO_CONTAINERS, &options.container) {
                options.container = "mp4".to_string();
            }
            if !has(VIDEO_QUALITIES, &options.quality) {
                options.quality = "1080".to_string();
            }
            if !has(VIDEO_CODECS, &options.video_codec) {
                options.video_codec = "any".to_string();
            }
            if !has(AUDIO_CODECS, &options.audio_codec) {
                options.audio_codec = "any".to_string();
            }

            if options.container == "webm" {
                if matches!(options.video_codec.as_str(), "h264" | "h265") {
                    options.video_codec = "vp9".to_string();
                }
                if options.audio_codec == "aac" {
                    options.audio_codec = "opus".to_string();
                }
            }

            if options.video_codec == "h264"
                && options
                    .quality
                    .parse::<u32>()
                    .map(|q| q > H264_MAX)
                    .unwrap_or(true)
            {
                options.quality = H264_MAX.to_string();
            }
        } else {
            if !has(AUDIO_CONTAINERS, &options.container) {
                options.container = "m4a".to_string();
            }
            if !has(AUDIO_QUALITIES, &options.quality) {
                options.quality = "best".to_string();
            }

            // Only once ffmpeg has definitely failed; while it is still downloading the
            // saved choice is kept.
            if status.ffmpeg_state == "error" && !status.ffmpeg {
                options.container = "m4a".to_string();
            }
        }
    }

    fn active_preset(&self) -> &'static str {
        PRESETS
            .iter()
            .enumerate()
            .find(|(index, _)| {
                let candidate = preset(*index);
                let o = &self.options;

                candidate.mode == o.mode
                    && candidate.container == o.container
                    && candidate.quality == o.quality
                    && (o.mode == "audio"
                        || (candidate.video_codec == o.video_codec
                            && candidate.audio_codec == o.audio_codec))
            })
            .map(|(_, (name, _))| *name)
            .unwrap_or("Custom")
    }

    fn rebuild_choices(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let video = self.options.mode == "video";
        let o = self.options.clone();

        self.container = Choice::new(
            if video {
                VIDEO_CONTAINERS
            } else {
                AUDIO_CONTAINERS
            },
            &o.container,
            window,
            cx,
        );
        self.quality = Choice::new(
            if video {
                VIDEO_QUALITIES
            } else {
                AUDIO_QUALITIES
            },
            &o.quality,
            window,
            cx,
        );
        self.video_codec = Choice::new(VIDEO_CODECS, &o.video_codec, window, cx);
        self.audio_codec = Choice::new(AUDIO_CODECS, &o.audio_codec, window, cx);

        let mut presets: Vec<(&str, &str)> =
            PRESETS.iter().map(|(name, _)| (*name, *name)).collect();
        presets.push(("Custom", "Custom"));
        self.presets = Choice::new(&presets, self.active_preset(), window, cx);

        let on_format =
            |this: &mut Self, _: Entity<_>, window: &mut Window, cx: &mut Context<Self>| {
                this.format_changed(window, cx)
            };

        self._choice_subscriptions = vec![
            cx.observe_in(self.container.state(), window, on_format),
            cx.observe_in(self.quality.state(), window, on_format),
            cx.observe_in(self.video_codec.state(), window, on_format),
            cx.observe_in(self.audio_codec.state(), window, on_format),
            cx.observe_in(self.presets.state(), window, |this, _, window, cx| {
                let chosen = this.presets.value(cx);

                if let Some(index) = PRESETS.iter().position(|(name, _)| *name == chosen)
                    && this.active_preset() != chosen
                {
                    this.set_options(preset(index), window, cx);
                }
            }),
        ];

        cx.notify();
    }

    fn set_options(&mut self, options: FormatOptions, window: &mut Window, cx: &mut Context<Self>) {
        self.options = options;
        self.normalize(cx);

        let saved = self.options.clone();
        self.store.update(cx, |store, cx| {
            store.settings.youtube_format = Some(saved);
            store.save_settings(cx);
        });

        self.rebuild_choices(window, cx);
    }

    fn format_changed(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let picked = FormatOptions {
            mode: self.options.mode.clone(),
            container: self.container.value(cx),
            quality: self.quality.value(cx),
            video_codec: self.video_codec.value(cx),
            audio_codec: self.audio_codec.value(cx),
        };

        // The selects notify for more than selection changes (opening, hovering).
        if picked.container.is_empty()
            || (picked.container == self.options.container
                && picked.quality == self.options.quality
                && picked.video_codec == self.options.video_codec
                && picked.audio_codec == self.options.audio_codec)
        {
            return;
        }

        self.set_options(picked, window, cx);
    }

    fn set_mode(&mut self, mode: &str, window: &mut Window, cx: &mut Context<Self>) {
        if self.options.mode == mode {
            return;
        }

        let index = PRESETS
            .iter()
            .position(|(_, options)| options[0] == mode)
            .unwrap_or(0);

        self.set_options(preset(index), window, cx);
    }

    fn reset_preview(&mut self) {
        self.info = None;
        self.probe_error.clear();
        self.selected.clear();
        self.single_from_playlist = false;
    }

    fn probe(&mut self, target: String, no_playlist: bool, quiet: bool, cx: &mut Context<Self>) {
        if !is_url(&target) {
            if !quiet {
                self.probe_error = "Enter a valid http(s) link".to_string();
                cx.notify();
            }
            return;
        }

        self.probe_token += 1;
        let token = self.probe_token;

        self.probing = true;
        self.reset_preview();
        cx.notify();

        let runner = YtDlp::runner(cx);
        let url = target.trim().to_string();
        let proxy = self.active_proxy(cx);
        let lookup =
            cx.background_spawn(async move { runner.probe(&url, no_playlist, proxy.as_ref()) });

        cx.spawn(async move |this, cx| {
            let result = lookup.await;

            this.update(cx, |this, cx| {
                // A newer lookup replaced this one while it was running.
                if token != this.probe_token {
                    return;
                }

                this.probing = false;

                match result {
                    Ok(info) => {
                        this.selected = info.entries.iter().map(|e| e.url.clone()).collect();
                        this.single_from_playlist = no_playlist && !info.is_playlist;

                        // A bare playlist link has no single video to fall back to.
                        if no_playlist && info.is_playlist {
                            this.probe_error =
                                "This link points to a playlist only; pick videos from the list instead."
                                    .to_string();
                        }

                        this.pending_title = Some(info.title.clone());
                        this.info = Some(info);
                    }
                    // A clipboard that just happens to hold some unrelated link shouldn't
                    // greet the user with an error, so auto-detection fails silently.
                    Err(_) if quiet => this.pending_clear_url = true,
                    Err(err) => this.probe_error = err,
                }

                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn paste_from_clipboard(&mut self, quiet: bool, window: &mut Window, cx: &mut Context<Self>) {
        let text = cx
            .read_from_clipboard()
            .and_then(|item| item.text())
            .map(|text| text.trim().to_string())
            .unwrap_or_default();

        if !is_url(&text) {
            if !quiet {
                self.probe_error = "The clipboard doesn't contain a link".to_string();
                cx.notify();
            }
            return;
        }

        self.url
            .update(cx, |input, cx| input.set_value(text.clone(), window, cx));
        self.probe(text, false, quiet, cx);
    }

    fn save_folder(&self, cx: &App) -> String {
        if self.folder.is_empty() {
            self.store.read(cx).settings.media_dir.clone()
        } else {
            self.folder.clone()
        }
    }

    fn pick_folder(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let picked = cx.prompt_for_paths(PathPromptOptions {
            files: false,
            directories: true,
            multiple: false,
            prompt: Some("Folder to save downloads".into()),
        });

        cx.spawn_in(window, async move |this, cx| {
            if let Ok(Ok(Some(paths))) = picked.await
                && let Some(path) = paths.first()
            {
                let folder = path.to_string_lossy().into_owned();

                this.update(cx, |this, cx| {
                    this.folder = folder;
                    cx.notify();
                })
                .ok();
            }
        })
        .detach();
    }

    /// The proxies lookups and downloads should go through, or `None` when switched off
    /// (or nothing is filled in).
    fn active_proxy(&self, cx: &App) -> Option<Proxies> {
        if !self.use_proxy {
            return None;
        }
        self.proxy.settings(cx).resolve()
    }

    fn save_proxy(&mut self, cx: &mut Context<Self>) {
        let enabled = self.use_proxy;
        let proxy = self.proxy.settings(cx);

        self.store.update(cx, |store, cx| {
            if store.settings.youtube_proxy_enabled != enabled
                || store.settings.youtube_proxy != proxy
            {
                store.settings.youtube_proxy_enabled = enabled;
                store.settings.youtube_proxy = proxy;
                store.save_settings(cx);
            }
        });
    }

    fn render_proxy_settings(&self, cx: &mut Context<Self>) -> impl IntoElement {
        const LABEL_WIDTH: f32 = 96.;
        const PORT_WIDTH: f32 = 84.;

        let colors = palette(cx);
        let proxy = &self.proxy;
        let configured = self.active_proxy(cx).is_some();

        let row = |label: &'static str,
                   host: &Entity<InputState>,
                   port: &Entity<InputState>,
                   disabled: bool| {
            let color = if disabled {
                colors.text_muted
            } else {
                colors.text
            };

            h_flex()
                .gap_2()
                .items_center()
                .child(
                    div()
                        .w(px(LABEL_WIDTH))
                        .flex_none()
                        .text_right()
                        .text_sm()
                        .text_color(color)
                        .child(label),
                )
                .child(div().flex_1().child(Input::new(host).disabled(disabled)))
                .child(div().text_sm().text_color(color).child("Port"))
                .child(
                    div()
                        .w(px(PORT_WIDTH))
                        .flex_none()
                        .child(Input::new(port).disabled(disabled)),
                )
        };

        // Lines the checkbox and radios up under the inputs, past the label column.
        let indented = || h_flex().pl(px(LABEL_WIDTH + 8.));

        v_flex()
            .gap_2()
            .child(row("HTTP Proxy", &proxy.http_host, &proxy.http_port, false))
            .child(
                indented().child(
                    Checkbox::new("yt-proxy-https-same")
                        .label("Also use this proxy for HTTPS")
                        .checked(proxy.https_same)
                        .on_change(cx.listener(|this, checked: &bool, window, cx| {
                            this.proxy.https_same = *checked;
                            this.proxy.mirror_https(window, cx);
                            this.save_proxy(cx);
                            cx.notify();
                        })),
                ),
            )
            .child(row(
                "HTTPS Proxy",
                &proxy.https_host,
                &proxy.https_port,
                proxy.https_same,
            ))
            .child(div().h_2())
            .child(row(
                "SOCKS Host",
                &proxy.socks_host,
                &proxy.socks_port,
                false,
            ))
            .child(
                indented().child(
                    RadioGroup::horizontal("yt-proxy-socks-version")
                        .child(Radio::new("yt-proxy-socks4").label("SOCKS v4"))
                        .child(Radio::new("yt-proxy-socks5").label("SOCKS v5"))
                        .selected_index(Some(usize::from(proxy.socks_v5)))
                        .on_change(cx.listener(|this, index: &usize, _, cx| {
                            this.proxy.socks_v5 = *index == 1;
                            this.save_proxy(cx);
                            cx.notify();
                        })),
                ),
            )
            .when(!configured, |this| {
                this.child(
                    div()
                        .text_sm()
                        .text_color(colors.text_muted)
                        .child("Enter an HTTP or SOCKS proxy host to download through it."),
                )
            })
    }

    fn selected_count(&self) -> usize {
        self.info
            .as_ref()
            .filter(|info| info.is_playlist)
            .map(|info| {
                info.entries
                    .iter()
                    .filter(|e| self.selected.contains(&e.url))
                    .count()
            })
            .unwrap_or(0)
    }

    fn can_download(&self, cx: &App) -> bool {
        let status = YtDlp::status(cx);

        self.info.as_ref().is_some_and(|info| {
            !self.store.read(cx).settings.media_dir.is_empty()
                && status.state == "ready"
                // Wait for ffmpeg on first launch rather than quietly falling back to low
                // quality.
                && status.ffmpeg_state != "installing"
                && (!self.use_proxy || self.active_proxy(cx).is_some())
                && (!info.is_playlist || self.selected_count() > 0)
        })
    }

    fn enqueue(&mut self, title: String, thumbnail: String, request: DownloadJob) {
        self.queue.push(QueueItem {
            title,
            thumbnail,
            status: Status::Queued,
            progress: 0.,
            error: String::new(),
            request,
        });
    }

    fn start_download(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if !self.can_download(cx) {
            return;
        }

        let Some(info) = self.info.clone() else {
            return;
        };
        let folder = self.save_folder(cx);
        let options = self.options.clone();
        let proxy = self.active_proxy(cx);
        self.save_proxy(cx);

        if !info.is_playlist {
            let name = self.file_name.read(cx).value().trim().to_string();

            self.enqueue(
                info.title.clone(),
                info.thumbnail.clone(),
                DownloadJob {
                    job_id: new_id(),
                    url: info.url.clone(),
                    folder,
                    file_name: if name.is_empty() {
                        info.title.clone()
                    } else {
                        name
                    },
                    options,
                    playlist: None,
                    proxy,
                },
            );
        } else {
            // Playlists can repeat a title; each file still needs its own name.
            let mut used: HashMap<String, usize> = HashMap::new();
            let count = info.entries.len();

            for (index, entry) in info.entries.iter().enumerate() {
                if !self.selected.contains(&entry.url) {
                    continue;
                }

                let seen = used.entry(entry.title.clone()).or_insert(0);
                *seen += 1;

                let file_name = if *seen > 1 {
                    format!("{} ({seen})", entry.title)
                } else {
                    entry.title.clone()
                };

                self.enqueue(
                    entry.title.clone(),
                    entry.thumbnail.clone(),
                    DownloadJob {
                        job_id: new_id(),
                        url: entry.url.clone(),
                        folder: folder.clone(),
                        file_name,
                        options: options.clone(),
                        playlist: Some(PlaylistRef {
                            id: info.id.clone(),
                            title: info.title.clone(),
                            index: index + 1,
                            count,
                        }),
                        proxy: proxy.clone(),
                    },
                );
            }
        }

        self.url
            .update(cx, |input, cx| input.set_value("", window, cx));
        self.reset_preview();
        self.run_queue(0, 0, cx);
        cx.notify();
    }

    // Downloads run one at a time so a large playlist doesn't hammer the site (and get rate
    // limited).
    fn run_queue(&mut self, added: usize, failed: usize, cx: &mut Context<Self>) {
        if self.running {
            return;
        }

        let Some(item) = self.queue.iter_mut().find(|i| i.status == Status::Queued) else {
            if added > 0 || failed > 0 {
                self.store.update(cx, |store, cx| {
                    if added > 0 {
                        store.toast(
                            ToastKind::Success,
                            format!("Added {added} download{} to the library", plural(added)),
                            cx,
                        );
                    }
                    if failed > 0 {
                        store.toast(
                            ToastKind::Error,
                            format!("{failed} download{} failed", plural(failed)),
                            cx,
                        );
                    }
                });
            }
            return;
        };

        item.status = Status::Downloading;
        self.running = true;

        let job = item.request.clone();
        let job_id = job.job_id.clone();
        let runner = YtDlp::runner(cx);
        let root = self.store.read(cx).settings.media_dir.clone();
        let (report, updates) = async_channel::unbounded::<(f32, bool)>();

        let download = cx.background_spawn(async move {
            runner.download(&job, &root, |fraction, status| {
                let _ = report.try_send((fraction, status == "processing"));
            })
        });

        cx.spawn(async move |this, cx| {
            while let Ok((fraction, processing)) = updates.recv().await {
                let id = job_id.clone();

                this.update(cx, |this, cx| {
                    if let Some(item) = this.queue.iter_mut().find(|i| i.request.job_id == id)
                        && matches!(item.status, Status::Downloading | Status::Processing)
                    {
                        item.progress = fraction;
                        item.status = if processing {
                            Status::Processing
                        } else {
                            Status::Downloading
                        };
                        cx.notify();
                    }
                })
                .ok();
            }

            let result = download.await;

            this.update(cx, |this, cx| {
                this.running = false;

                let (mut added, mut failed) = (added, failed);

                if let Some(item) = this.queue.iter_mut().find(|i| i.request.job_id == job_id) {
                    match result {
                        Ok(downloaded) => {
                            item.status = Status::Done;
                            item.progress = 1.;
                            added += 1;

                            let thumbnail = downloaded.thumbnail;

                            this.store.update(cx, |store, cx| {
                                store.add_media(
                                    json!([downloaded.media]),
                                    false,
                                    cx,
                                    move |store, added, cx| {
                                        // The cover can only be keyed by the media's id, so
                                        // it goes up after the item exists.
                                        let id =
                                            added.and_then(|a| a.into_iter().next()).map(|m| m.id);

                                        if let (Some(id), Some(file)) = (id, thumbnail) {
                                            store.upload_cover(id, file, cx);
                                        }
                                    },
                                )
                            });
                        }
                        Err(err) if err == "Cancelled" => item.status = Status::Cancelled,
                        Err(err) => {
                            item.status = Status::Failed;
                            item.error = err;
                            failed += 1;
                        }
                    }
                }

                this.run_queue(added, failed, cx);
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn banner(&self, cx: &mut Context<Self>) -> Vec<gpui_kit::AnyElement> {
        let colors = palette(cx);
        let status = YtDlp::status(cx);
        let mut banners = Vec::new();

        let panel = |tint: u32| {
            h_flex()
                .gap_3()
                .p_3()
                .rounded_lg()
                .justify_between()
                .items_center()
                .text_sm()
                .text_color(colors.text)
                .bg(rgba(tint))
        };

        if status.state == "installing" {
            banners.push(
                panel(0x71717b33)
                    .justify_start()
                    .child(Spinner::new().small())
                    .child(format!(
                        "Downloading yt-dlp… {}%",
                        (status.progress * 100.).round()
                    ))
                    .into_any_element(),
            );
        } else if status.state != "ready" {
            banners.push(
                panel(0xfb2c3626)
                    .child(if status.error.is_empty() {
                        "yt-dlp is not installed.".to_string()
                    } else {
                        status.error.clone()
                    })
                    .child(
                        Button::new("yt-install")
                            .link()
                            .label("Install")
                            .on_click(|_, _, cx| YtDlp::install(cx)),
                    )
                    .into_any_element(),
            );
        } else if status.update_available {
            banners.push(
                panel(0x615fff26)
                    .child(format!(
                        "yt-dlp {} is available (installed {}).",
                        status.latest, status.version
                    ))
                    .child(
                        Button::new("yt-update")
                            .link()
                            .label("Update")
                            .on_click(|_, _, cx| YtDlp::install(cx)),
                    )
                    .into_any_element(),
            );
        }

        if status.ffmpeg_state == "installing" {
            banners.push(
                panel(0x71717b33)
                    .justify_start()
                    .child(Spinner::new().small())
                    .child(format!(
                        "Downloading ffmpeg… {}%",
                        (status.ffmpeg_progress * 100.).round()
                    ))
                    .into_any_element(),
            );
        }

        // The Electron build lent yt-dlp its own Node; natively it needs one on the machine.
        if status.state == "ready" && status.js_runtime.is_empty() {
            banners.push(
                panel(0xfe9a0026)
                    .child(
                        "No JavaScript runtime (Deno, Node or Bun) was found. YouTube links may \
                         fail until one is installed.",
                    )
                    .into_any_element(),
            );
        }

        banners
    }
}

impl Render for YoutubeDialog {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        // Applied here because setting an input's value needs the window.
        if let Some(title) = self.pending_title.take() {
            self.file_name
                .update(cx, |input, cx| input.set_value(title, window, cx));
        }
        if std::mem::take(&mut self.pending_clear_url) {
            self.url
                .update(cx, |input, cx| input.set_value("", window, cx));
        }

        let colors = palette(cx);
        let store = self.store.clone();
        let status = YtDlp::status(cx);
        let media_dir = self.store.read(cx).settings.media_dir.clone();
        let save_folder = self.save_folder(cx);
        let selected_count = self.selected_count();
        let can_download = self.can_download(cx);
        let video_mode = self.options.mode == "video";
        let info = self.info.clone();

        let heading = |text: &'static str| {
            div()
                .font_weight(gpui_kit::FontWeight::SEMIBOLD)
                .text_color(colors.text)
                .child(text)
        };

        let card = || v_flex().gap_3().p_4().rounded_xl().bg(rgba(0x71717b33));

        let codec_note = if !video_mode {
            if matches!(self.options.container.as_str(), "flac" | "wav") {
                "Lossless container; the source audio is converted without further loss."
            } else {
                ""
            }
        } else if self.options.video_codec == "h264" {
            "H.264 codec selected. Maximum quality is limited to 1080p."
        } else if self.options.container == "webm" {
            "WebM supports VP9/AV1 video with Opus audio."
        } else if self.options.video_codec == "av1" {
            "AV1 may not play on older hardware."
        } else {
            ""
        };

        let preview = if self.probing {
            Some(
                card()
                    .items_center()
                    .p_8()
                    .child(Spinner::new())
                    .into_any_element(),
            )
        } else {
            info.as_ref().map(|info| {
                if !info.is_playlist {
                    card()
                        .child(
                            h_flex()
                                .gap_4()
                                .items_center()
                                .when(!info.thumbnail.is_empty(), |this| {
                                    this.child(artwork(
                                        &store,
                                        Some(&info.thumbnail),
                                        assets::UNKNOWN_VIDEO,
                                        160.,
                                        window,
                                        cx,
                                    ))
                                })
                                .child(
                                    v_flex()
                                        .min_w_0()
                                        .gap_1()
                                        .child(
                                            div()
                                                .line_clamp(2)
                                                .font_weight(gpui_kit::FontWeight::SEMIBOLD)
                                                .text_color(colors.text)
                                                .child(info.title.clone()),
                                        )
                                        .child(
                                            div()
                                                .text_sm()
                                                .text_color(colors.text_muted)
                                                .child(info.uploader.clone()),
                                        )
                                        .child(
                                            div().text_sm().text_color(colors.text_muted).child(
                                                [
                                                    format_duration(info.duration),
                                                    if info.view_count > 0 {
                                                        format!(
                                                            "{} views",
                                                            format_views(info.view_count)
                                                        )
                                                    } else {
                                                        String::new()
                                                    },
                                                ]
                                                .into_iter()
                                                .filter(|s| !s.is_empty())
                                                .collect::<Vec<_>>()
                                                .join(" · "),
                                            ),
                                        ),
                                ),
                        )
                        .when(self.single_from_playlist, |this| {
                            this.child(
                                h_flex().justify_end().child(
                                    Button::new("yt-entire")
                                        .link()
                                        .label("Entire Playlist")
                                        .on_click(cx.listener(|this, _, _, cx| {
                                            let url = this.url.read(cx).value().to_string();
                                            this.probe(url, false, false, cx);
                                        })),
                                ),
                            )
                        })
                        .into_any_element()
                } else {
                    let entries: Vec<_> = info
                        .entries
                        .iter()
                        .enumerate()
                        .map(|(index, entry)| {
                            let url = entry.url.clone();

                            h_flex()
                                .gap_3()
                                .p_2()
                                .items_center()
                                .rounded_lg()
                                .bg(rgba(0x71717b26))
                                .child(
                                    Checkbox::new(("yt-entry", index))
                                        .checked(self.selected.contains(&entry.url))
                                        .on_change(cx.listener(
                                            move |this, checked: &bool, _, cx| {
                                                if *checked {
                                                    this.selected.insert(url.clone());
                                                } else {
                                                    this.selected.remove(&url);
                                                }
                                                cx.notify();
                                            },
                                        )),
                                )
                                .child(
                                    v_flex()
                                        .min_w_0()
                                        .child(
                                            div()
                                                .truncate()
                                                .text_color(colors.text)
                                                .child(entry.title.clone()),
                                        )
                                        .child(
                                            div()
                                                .text_sm()
                                                .text_color(colors.text_muted)
                                                .child(format_duration(entry.duration)),
                                        ),
                                )
                        })
                        .collect();

                    let all: HashSet<String> = info.entries.iter().map(|e| e.url.clone()).collect();

                    card()
                        .child(
                            h_flex()
                                .justify_between()
                                .gap_2()
                                .child(
                                    v_flex().min_w_0().child(heading("Entire Playlist")).child(
                                        div()
                                            .truncate()
                                            .text_sm()
                                            .text_color(colors.text_muted)
                                            .child(if info.uploader.is_empty() {
                                                info.title.clone()
                                            } else {
                                                format!("{} · {}", info.title, info.uploader)
                                            }),
                                    ),
                                )
                                .child(
                                    Button::new("yt-single")
                                        .link()
                                        .label("Single Video")
                                        .on_click(cx.listener(|this, _, _, cx| {
                                            let url = this.url.read(cx).value().to_string();
                                            this.probe(url, true, false, cx);
                                        })),
                                ),
                        )
                        .child(
                            h_flex()
                                .gap_4()
                                .items_center()
                                .child(
                                    Button::new("yt-select-all")
                                        .link()
                                        .label("Select All")
                                        .on_click(cx.listener(move |this, _, _, cx| {
                                            this.selected = all.clone();
                                            cx.notify();
                                        })),
                                )
                                .child(
                                    Button::new("yt-deselect-all")
                                        .link()
                                        .label("Deselect All")
                                        .on_click(cx.listener(|this, _, _, cx| {
                                            this.selected.clear();
                                            cx.notify();
                                        })),
                                )
                                .child(
                                    div()
                                        .ml_auto()
                                        .text_sm()
                                        .text_color(colors.text_muted)
                                        .child(format!(
                                            "{selected_count} / {}",
                                            info.entries.len()
                                        )),
                                ),
                        )
                        .child(
                            v_flex()
                                .id("yt-entries")
                                .gap_2()
                                .max_h(px(288.))
                                .overflow_y_scroll()
                                .children(entries),
                        )
                        .into_any_element()
                }
            })
        };

        let format = info.as_ref().map(|_| {
            let mode_button = |mode: &'static str, label: &'static str, cx: &mut Context<Self>| {
                Button::new(mode)
                    .small()
                    .label(label)
                    .selected(self.options.mode == mode)
                    .on_click(cx.listener(move |this, _, window, cx| this.set_mode(mode, window, cx)))
            };

            let labelled = |label: &'static str, choice: &Choice, disabled: bool| {
                v_flex()
                    .flex_1()
                    .gap_1()
                    .child(div().text_sm().text_color(colors.text).child(label))
                    .child(choice.element().disabled(disabled))
            };

            v_flex()
                .gap_3()
                .child(
                    h_flex()
                        .justify_between()
                        .items_center()
                        .child(heading("Format"))
                        .child(
                            h_flex()
                                .gap_2()
                                .items_center()
                                .child(div().text_sm().text_color(colors.text).child("Quick Presets"))
                                .child(div().w(px(200.)).child(self.presets.element())),
                        ),
                )
                .child(
                    h_flex()
                        .gap_1()
                        .child(mode_button("video", "Video", cx))
                        .child(mode_button("audio", "Audio", cx)),
                )
                .child(
                    h_flex()
                        .gap_4()
                        .child(labelled("File Type", &self.container, false))
                        .child(labelled(
                            "Quality",
                            &self.quality,
                            !video_mode
                                && (matches!(self.options.container.as_str(), "flac" | "wav")
                                    || !status.ffmpeg),
                        )),
                )
                .when(video_mode, |this| {
                    this.child(
                        h_flex()
                            .gap_4()
                            .child(labelled("Video Codec", &self.video_codec, !status.ffmpeg))
                            .child(labelled("Audio Codec", &self.audio_codec, !status.ffmpeg)),
                    )
                })
                .map(|this| {
                    if !status.ffmpeg && status.ffmpeg_state != "installing" {
                        this.child(
                            h_flex()
                                .gap_2()
                                .items_center()
                                .text_sm()
                                .text_color(gpui_kit::rgb(0xe17100))
                                .child(div().flex_1().child(format!(
                                    "{} Without it only single-file formats can be downloaded and quality is limited.",
                                    if status.ffmpeg_error.is_empty() {
                                        "ffmpeg is not installed."
                                    } else {
                                        status.ffmpeg_error.as_str()
                                    }
                                )))
                                .child(
                                    Button::new("yt-ffmpeg")
                                        .link()
                                        .label("Install ffmpeg")
                                        .on_click(|_, _, cx| YtDlp::install_ffmpeg(cx)),
                                ),
                        )
                    } else if !codec_note.is_empty() {
                        this.child(
                            div()
                                .text_sm()
                                .text_color(colors.text_muted)
                                .child(codec_note),
                        )
                    } else {
                        this
                    }
                })
        });

        let destination = info.as_ref().map(|info| {
            v_flex().gap_2().child(heading("Save Folder")).map(|this| {
                if media_dir.is_empty() {
                    let store = store.clone();

                    this.child(
                        h_flex()
                            .gap_3()
                            .p_3()
                            .rounded_lg()
                            .justify_between()
                            .text_sm()
                            .text_color(colors.text)
                            .bg(rgba(0xfe9a0026))
                            .child("Set a Local Media Directory in Preferences to download.")
                            .child(
                                Button::new("yt-preferences")
                                    .link()
                                    .label("Open Preferences")
                                    .on_click(move |_, window, cx| {
                                        window.close_dialog(cx);
                                        open_preferences(&store, window, cx);
                                    }),
                            ),
                    )
                } else {
                    this.child(
                        h_flex()
                            .gap_2()
                            .items_center()
                            .child(
                                div()
                                    .flex_1()
                                    .min_w_0()
                                    .px_3()
                                    .py_1p5()
                                    .rounded_md()
                                    .truncate()
                                    .border_1()
                                    .border_color(colors.separator)
                                    .text_color(colors.text_muted)
                                    .child(save_folder.clone()),
                            )
                            .child(Button::new("yt-folder").label("Select…").on_click(
                                cx.listener(|this, _, window, cx| this.pick_folder(window, cx)),
                            )),
                    )
                    .when(!info.is_playlist, |this| {
                        this.child(Input::new(&self.file_name))
                    })
                }
            })
        });

        let downloads = (!self.queue.is_empty()).then(|| {
            let rows: Vec<_> = self
                .queue
                .iter()
                .enumerate()
                .map(|(index, item)| {
                    let job_id = item.request.job_id.clone();

                    let detail = match item.status {
                        Status::Downloading => Progress::new(("yt-progress", index))
                            .value(item.progress * 100.)
                            .into_any_element(),
                        status => div()
                            .truncate()
                            .text_xs()
                            .text_color(if status == Status::Failed {
                                colors.danger
                            } else {
                                colors.text_muted
                            })
                            .child(match status {
                                Status::Queued => "Waiting…".to_string(),
                                Status::Processing => "Processing…".to_string(),
                                Status::Done => "Added to library".to_string(),
                                Status::Cancelled => "Cancelled".to_string(),
                                _ if item.error.is_empty() => "Failed".to_string(),
                                _ => item.error.clone(),
                            })
                            .into_any_element(),
                    };

                    let action = match item.status {
                        Status::Done => div()
                            .text_color(colors.success)
                            .child("✓")
                            .into_any_element(),
                        Status::Failed | Status::Cancelled => {
                            icon_button(("yt-retry", index), IconName::RefreshCw)
                                .tooltip("Retry")
                                .on_click(cx.listener(move |this, _, _, cx| {
                                    if let Some(item) =
                                        this.queue.iter_mut().find(|i| i.request.job_id == job_id)
                                    {
                                        item.status = Status::Queued;
                                        item.progress = 0.;
                                        item.error.clear();
                                    }
                                    this.run_queue(0, 0, cx);
                                    cx.notify();
                                }))
                                .into_any_element()
                        }
                        _ => icon_button(("yt-cancel", index), IconName::X)
                            .tooltip("Cancel")
                            .on_click(cx.listener(move |this, _, _, cx| {
                                if let Some(item) =
                                    this.queue.iter_mut().find(|i| i.request.job_id == job_id)
                                {
                                    if item.status == Status::Queued {
                                        item.status = Status::Cancelled;
                                    } else {
                                        cancel_download(&job_id);
                                    }
                                }
                                cx.notify();
                            }))
                            .into_any_element(),
                    };

                    h_flex()
                        .gap_3()
                        .p_2()
                        .items_center()
                        .rounded_lg()
                        .bg(rgba(0x71717b33))
                        .when(!item.thumbnail.is_empty(), |this| {
                            this.child(artwork(
                                &store,
                                Some(&item.thumbnail),
                                assets::UNKNOWN_VIDEO,
                                48.,
                                window,
                                cx,
                            ))
                        })
                        .child(
                            v_flex()
                                .flex_1()
                                .min_w_0()
                                .gap_1()
                                .child(
                                    div()
                                        .truncate()
                                        .text_sm()
                                        .text_color(colors.text)
                                        .child(item.title.clone()),
                                )
                                .child(detail),
                        )
                        .child(action)
                })
                .collect();

            v_flex()
                .gap_2()
                .child(
                    h_flex()
                        .justify_between()
                        .items_center()
                        .child(heading("Downloads"))
                        .child(
                            Button::new("yt-clear")
                                .link()
                                .label("Clear Finished")
                                .on_click(cx.listener(|this, _, _, cx| {
                                    this.queue.retain(|item| {
                                        matches!(
                                            item.status,
                                            Status::Queued
                                                | Status::Downloading
                                                | Status::Processing
                                        )
                                    });
                                    cx.notify();
                                })),
                        ),
                )
                .child(
                    v_flex()
                        .id("yt-queue")
                        .gap_2()
                        .max_h(px(240.))
                        .overflow_y_scroll()
                        .children(rows),
                )
        });

        let has_info = info.is_some();
        let download_label: SharedString = match &info {
            Some(info) if info.is_playlist => {
                format!("Download Selected ({selected_count})").into()
            }
            _ => "Download".into(),
        };

        v_flex()
            .gap_4()
            .child(
                v_flex()
                    .id("yt-scroll")
                    .gap_5()
                    .max_h(window.viewport_size().height * 0.7)
                    .overflow_y_scroll()
                    .children(self.banner(cx))
                    .child(
                        v_flex()
                            .gap_2()
                            .child(heading("Video / Playlist URL"))
                            .child(
                                h_flex()
                                    .gap_2()
                                    .child(div().flex_1().child(Input::new(&self.url)))
                                    .child(
                                        icon_button("yt-paste", IconName::Copy)
                                            .tooltip("Paste from clipboard")
                                            .on_click(cx.listener(|this, _, window, cx| {
                                                this.paste_from_clipboard(false, window, cx)
                                            })),
                                    )
                                    .child(
                                        icon_button("yt-lookup", IconName::Search)
                                            .tooltip("Look up link")
                                            .disabled(self.probing)
                                            .on_click(cx.listener(|this, _, _, cx| {
                                                let url = this.url.read(cx).value().to_string();
                                                this.probe(url, false, false, cx);
                                            })),
                                    ),
                            )
                            .when(!self.probe_error.is_empty(), |this| {
                                this.child(
                                    div()
                                        .text_sm()
                                        .text_color(colors.danger)
                                        .child(SharedString::from(self.probe_error.clone())),
                                )
                            }),
                    )
                    .child(
                        v_flex()
                            .gap_2()
                            .child(
                                Checkbox::new("yt-use-proxy")
                                    .label("Download through a proxy")
                                    .checked(self.use_proxy)
                                    .on_change(cx.listener(|this, checked: &bool, _, cx| {
                                        this.use_proxy = *checked;
                                        this.save_proxy(cx);
                                        cx.notify();
                                    })),
                            )
                            .when(self.use_proxy, |this| {
                                this.child(self.render_proxy_settings(cx))
                            }),
                    )
                    .children(preview)
                    .children(format)
                    .children(destination)
                    .children(downloads),
            )
            .child(
                h_flex()
                    .justify_end()
                    .gap_3()
                    .child(
                        Button::new("yt-close")
                            .label(if !self.queue.is_empty() && !has_info {
                                "Close"
                            } else {
                                "Cancel"
                            })
                            .on_click(|_, window, cx| window.close_dialog(cx)),
                    )
                    .child(
                        Button::new("yt-download")
                            .primary()
                            .label(download_label)
                            .disabled(!can_download)
                            .on_click(
                                cx.listener(|this, _, window, cx| this.start_download(window, cx)),
                            ),
                    ),
            )
    }
}
