//! Dialogs and drawers. The window's `Root` owns the overlay layers; these functions build
//! the content view and hand it over.

pub mod artwork_search;
pub mod edit;
pub mod smart;
pub mod sync;
pub mod youtube;

use gpui_kit::assets::IconName;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::checkbox::Checkbox;
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::progress::Progress;
use gpui_kit::component::select::{SearchableVec, Select, SelectState};
use gpui_kit::component::{
    Disableable as _, IndexPath, Placement, Sizable as _, WindowExt as _, h_flex, v_flex,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    App, AppContext as _, ClipboardItem, Context, Entity, InteractiveElement as _, IntoElement,
    ParentElement as _, PathPromptOptions, Render, SharedString, StatefulInteractiveElement as _,
    Styled as _, Window, div, px,
};

use super::{icon_button, palette};
use crate::gql;
use crate::store::{Store, ToastKind, TranscriptionState};
use crate::transcribe;
use crate::updater::{UpdateState, Updater};
use crate::util::{from_now, plural};
use crate::ytdlp::YtDlp;

/// A dropdown over `(label, value)` pairs — what `AppSelect.svelte` was.
pub struct Choice {
    state: Entity<SelectState<SearchableVec<SharedString>>>,
    values: Vec<String>,
    labels: Vec<SharedString>,
}

impl Choice {
    pub fn new<T: 'static>(
        options: &[(&str, &str)],
        selected: &str,
        window: &mut Window,
        cx: &mut Context<T>,
    ) -> Self {
        let options: Vec<(String, String)> = options
            .iter()
            .map(|(label, value)| (label.to_string(), value.to_string()))
            .collect();

        Self::owned(options, selected, window, cx)
    }

    pub fn owned<T: 'static>(
        options: Vec<(String, String)>,
        selected: &str,
        window: &mut Window,
        cx: &mut Context<T>,
    ) -> Self {
        Self::build(options, selected, false, window, cx)
    }

    /// Like `owned`, but typing into the open dropdown filters it — for long lists such as
    /// collections and users.
    pub fn searchable<T: 'static>(
        options: Vec<(String, String)>,
        selected: &str,
        window: &mut Window,
        cx: &mut Context<T>,
    ) -> Self {
        Self::build(options, selected, true, window, cx)
    }

    fn build<T: 'static>(
        options: Vec<(String, String)>,
        selected: &str,
        searchable: bool,
        window: &mut Window,
        cx: &mut Context<T>,
    ) -> Self {
        let labels: Vec<SharedString> = options.iter().map(|(l, _)| l.clone().into()).collect();
        let values: Vec<String> = options.into_iter().map(|(_, v)| v).collect();
        let index = values.iter().position(|v| v == selected);

        let state = cx.new(|cx| {
            SelectState::new(
                SearchableVec::new(labels.clone()),
                index.map(|row| IndexPath::default().row(row)),
                window,
                cx,
            )
            .searchable(searchable)
        });

        Self {
            state,
            values,
            labels,
        }
    }

    pub fn value(&self, cx: &App) -> String {
        let selected = self.state.read(cx).selected_value().cloned();

        selected
            .and_then(|label| self.labels.iter().position(|l| *l == label))
            .and_then(|index| self.values.get(index).cloned())
            .unwrap_or_default()
    }

    pub fn state(&self) -> &Entity<SelectState<SearchableVec<SharedString>>> {
        &self.state
    }

    pub fn element(&self) -> Select<SearchableVec<SharedString>> {
        Select::new(&self.state)
    }
}

// ------------------------------------------------------------------ preferences

pub fn open_preferences(store: &Entity<Store>, window: &mut Window, cx: &mut App) {
    let view = cx.new(|cx| Preferences::new(store.clone(), window, cx));

    window.open_dialog(cx, move |dialog, _, _| {
        dialog.title("Preferences").w(px(460.)).child(view.clone())
    });
}

/// `AppPreferences.svelte`.
pub struct Preferences {
    store: Entity<Store>,
    media_dir: Entity<InputState>,
    api_url: Entity<InputState>,
    storage_url: Entity<InputState>,
    token: Entity<InputState>,
}

impl Preferences {
    fn new(store: Entity<Store>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let settings = store.read(cx).settings.clone();
        let mut input =
            |value: String| cx.new(|cx| InputState::new(window, cx).default_value(value));

        Self {
            media_dir: input(settings.media_dir),
            api_url: input(settings.api_url),
            storage_url: input(settings.storage_url),
            token: input(settings.listenbrainz_token),
            store,
        }
    }

    fn pick_media_dir(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let picked = cx.prompt_for_paths(PathPromptOptions {
            files: false,
            directories: true,
            multiple: false,
            prompt: None,
        });

        cx.spawn_in(window, async move |this, cx| {
            let Ok(Ok(Some(paths))) = picked.await else {
                return;
            };

            let Some(dir) = paths.first().map(|p| p.to_string_lossy().into_owned()) else {
                return;
            };

            this.update_in(cx, |this, window, cx| {
                this.media_dir
                    .update(cx, |input, cx| input.set_value(dir.clone(), window, cx));

                this.store.update(cx, |store, cx| {
                    store.settings.media_dir = dir;
                    store.save_settings(cx);
                });
            })
            .ok();
        })
        .detach();
    }

    fn save(
        &mut self,
        message: &'static str,
        cx: &mut Context<Self>,
        apply: impl FnOnce(&mut Store, String),
        field: fn(&Self) -> &Entity<InputState>,
    ) {
        let value = field(self).read(cx).value().trim().to_string();

        self.store.update(cx, |store, cx| {
            apply(store, value);
            store.save_settings(cx);
            store.toast(ToastKind::Success, message, cx);
        });
    }
}

impl Render for Preferences {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let remote = self.store.read(cx).remote_address();
        let ytdlp = YtDlp::status(cx);
        let update = Updater::status(cx);

        let row =
            |label: &'static str, input: &Entity<InputState>, action: gpui_kit::AnyElement| {
                h_flex()
                    .items_end()
                    .gap_2()
                    .child(
                        v_flex()
                            .flex_1()
                            .gap_1()
                            .child(div().text_sm().text_color(colors.text).child(label))
                            .child(Input::new(input)),
                    )
                    .child(action)
            };

        let readonly = |label: &'static str, value: String| {
            v_flex()
                .flex_1()
                .gap_1()
                .child(div().text_sm().text_color(colors.text).child(label))
                .child(
                    div()
                        .px_2()
                        .py_1()
                        .rounded_md()
                        .border_1()
                        .border_color(colors.separator)
                        .text_color(colors.text_muted)
                        .truncate()
                        .child(value),
                )
        };

        let ytdlp_text = if ytdlp.state == "installing" {
            format!("Downloading… {}%", (ytdlp.progress * 100.).round())
        } else if !ytdlp.version.is_empty() {
            if ytdlp.update_available {
                format!("{} ({} available)", ytdlp.version, ytdlp.latest)
            } else {
                ytdlp.version.clone()
            }
        } else if !ytdlp.error.is_empty() {
            ytdlp.error.clone()
        } else {
            "Not installed".to_string()
        };

        let ffmpeg_text = if ytdlp.ffmpeg_state == "installing" {
            format!("Downloading… {}%", (ytdlp.ffmpeg_progress * 100.).round())
        } else if ytdlp.ffmpeg {
            if ytdlp.ffmpeg_source == "system" {
                "Using the system ffmpeg".to_string()
            } else {
                "Installed by Lumiere Player".to_string()
            }
        } else if !ytdlp.ffmpeg_error.is_empty() {
            ytdlp.ffmpeg_error.clone()
        } else {
            "Not installed".to_string()
        };

        let installing = ytdlp.state == "installing";

        let current = env!("CARGO_PKG_VERSION");
        let update_text = match &update.state {
            UpdateState::Checking => format!("{current} (checking…)"),
            UpdateState::Downloading(fraction) => format!(
                "{current} (downloading {}… {}%)",
                update.latest,
                (fraction * 100.).round()
            ),
            UpdateState::Ready => format!("{current} ({} installs on quit)", update.latest),
            UpdateState::Available => format!("{current} ({} available)", update.latest),
            UpdateState::Error(error) => error.clone(),
            UpdateState::Idle => current.to_string(),
        };

        v_flex()
            .gap_3()
            .child(row(
                "Local Media Directory",
                &self.media_dir,
                icon_button("pick-media-dir", IconName::Folder)
                    .on_click(cx.listener(|this, _, window, cx| this.pick_media_dir(window, cx)))
                    .into_any_element(),
            ))
            .child(row(
                "API Url",
                &self.api_url,
                icon_button("save-api-url", IconName::Save)
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.save(
                            "API URL saved",
                            cx,
                            |store, value| store.settings.api_url = value,
                            |this| &this.api_url,
                        )
                    }))
                    .into_any_element(),
            ))
            .child(row(
                "Storage Url",
                &self.storage_url,
                icon_button("save-storage-url", IconName::Save)
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.save(
                            "Storage URL saved",
                            cx,
                            |store, value| store.settings.storage_url = value,
                            |this| &this.storage_url,
                        )
                    }))
                    .into_any_element(),
            ))
            .child(row(
                "ListenBrainz Token",
                &self.token,
                icon_button("save-token", IconName::Save)
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.save(
                            "ListenBrainz Token saved",
                            cx,
                            |store, value| store.settings.listenbrainz_token = value,
                            |this| &this.token,
                        )
                    }))
                    .into_any_element(),
            ))
            .child(
                Checkbox::new("show-adult")
                    .label("Show adult content in search")
                    .checked(self.store.read(cx).settings.show_adult)
                    .on_change(cx.listener(|this, checked: &bool, _, cx| {
                        let checked = *checked;
                        this.store.update(cx, |store, cx| {
                            store.settings.show_adult = checked;
                            store.save_settings(cx);
                        });
                        cx.notify();
                    })),
            )
            .child(
                h_flex()
                    .items_end()
                    .gap_2()
                    .child(readonly("Lumiere Player", update_text))
                    .child(
                        icon_button("check-update", IconName::RefreshCw)
                            .tooltip("Check for updates")
                            .disabled(matches!(
                                update.state,
                                UpdateState::Checking | UpdateState::Downloading(_)
                            ))
                            .on_click(|_, _, cx| Updater::check(true, cx)),
                    )
                    .when(update.state == UpdateState::Ready, |this| {
                        this.child(
                            Button::new("restart-update")
                                .small()
                                .label("Restart to Update")
                                .on_click(|_, _, cx| Updater::restart(cx)),
                        )
                    })
                    // A copy that can't replace itself, or a failed attempt: get it by hand.
                    .when(
                        !update.latest.is_empty()
                            && (update.state == UpdateState::Available
                                || matches!(update.state, UpdateState::Error(_))),
                        |this| {
                            this.child(
                                icon_button("open-release", IconName::ExternalLink)
                                    .tooltip("Open the release page")
                                    .on_click(|_, _, cx| Updater::open_release_page(cx)),
                            )
                        },
                    ),
            )
            .child(
                h_flex()
                    .items_end()
                    .gap_2()
                    .child(readonly("yt-dlp", ytdlp_text))
                    .child(
                        icon_button("check-ytdlp", IconName::RefreshCw)
                            .tooltip("Check for updates")
                            .disabled(installing)
                            .on_click(|_, _, cx| YtDlp::check_update(true, cx)),
                    )
                    .when(
                        ytdlp.update_available
                            || ytdlp.state == "error"
                            || ytdlp.state == "missing",
                        |this| {
                            this.child(
                                icon_button("install-ytdlp", IconName::Download)
                                    .tooltip(if ytdlp.version.is_empty() {
                                        "Install yt-dlp"
                                    } else {
                                        "Update yt-dlp"
                                    })
                                    .disabled(installing)
                                    .on_click(|_, _, cx| YtDlp::install(cx)),
                            )
                        },
                    ),
            )
            .child(
                h_flex()
                    .items_end()
                    .gap_2()
                    .child(readonly("ffmpeg", ffmpeg_text))
                    .when(
                        !ytdlp.ffmpeg && ytdlp.ffmpeg_state != "installing",
                        |this| {
                            this.child(
                                icon_button("install-ffmpeg", IconName::Download)
                                    .tooltip("Install ffmpeg")
                                    .on_click(|_, _, cx| YtDlp::install_ffmpeg(cx)),
                            )
                        },
                    ),
            )
            .when(!remote.is_empty(), |this| {
                let store = self.store.clone();
                let address = remote.clone();

                this.child(
                    h_flex()
                        .items_end()
                        .gap_2()
                        .child(readonly("Remote Play Address", remote))
                        .child(icon_button("copy-remote", IconName::Copy).on_click(
                            move |_, _, cx| {
                                cx.write_to_clipboard(ClipboardItem::new_string(address.clone()));
                                store.update(cx, |store, cx| {
                                    store.toast(ToastKind::Success, "Remote address copied", cx)
                                });
                            },
                        )),
                )
            })
    }
}

// -------------------------------------------------------------------- transfers

pub fn open_transfers(store: &Entity<Store>, window: &mut Window, cx: &mut App) {
    let view = cx.new(|_| Transfers {
        store: store.clone(),
    });

    window.open_sheet_at(Placement::Left, cx, move |sheet, _, _| {
        sheet
            .title("Notifications")
            .size(px(360.))
            .child(view.clone())
    });
}

/// `AppNotification.svelte`: uploads and downloads with their progress.
pub struct Transfers {
    store: Entity<Store>,
}

impl Render for Transfers {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();
        let transfers = self.store.read(cx).transfers.clone();
        let transcriptions = self.store.read(cx).transcriptions.clone();

        if transfers.is_empty() && transcriptions.is_empty() {
            return div()
                .p_4()
                .text_color(colors.text)
                .child("No notifications")
                .into_any_element();
        }

        v_flex()
            .id("transfers")
            .size_full()
            .overflow_y_scroll()
            .children(transcriptions.into_iter().map(|job| {
                let id = job.id.clone();
                let (label, fraction) = job.state.describe();
                let failed = matches!(job.state, TranscriptionState::Failed(_));

                let action =
                    |name: &str,
                     icon: IconName,
                     tip: &'static str,
                     run: fn(&mut Store, &str, &mut Context<Store>)| {
                        let store = store.clone();
                        let id = id.clone();

                        icon_button(SharedString::from(format!("{name}-{id}")), icon)
                            .tooltip(tip)
                            .on_click(move |_, _, cx| {
                                store.update(cx, |store, cx| run(store, &id, cx))
                            })
                    };

                let status = div()
                    .flex_1()
                    .text_xs()
                    .text_color(if failed {
                        colors.danger
                    } else {
                        colors.text_muted
                    })
                    .child(label);

                let body = match &job.state {
                    TranscriptionState::Queued | TranscriptionState::Running(_) => v_flex()
                        .gap_1()
                        .child(h_flex().gap_2().items_center().child(status).child(action(
                            "cancel-sub",
                            IconName::X,
                            "Cancel",
                            |store, id, cx| store.cancel_transcription(id, cx),
                        )))
                        .when_some(fraction, |this, fraction| {
                            this.child(
                                Progress::new(SharedString::from(format!("sub-progress-{id}")))
                                    .value(fraction * 100.),
                            )
                        })
                        .into_any_element(),
                    TranscriptionState::Done => h_flex()
                        .gap_2()
                        .items_center()
                        .child(status)
                        .child(action(
                            "remove-sub",
                            IconName::X,
                            "Remove",
                            |store, id, cx| store.remove_transcription(id, cx),
                        ))
                        .into_any_element(),
                    TranscriptionState::Failed(_) | TranscriptionState::Cancelled => h_flex()
                        .gap_2()
                        .items_center()
                        .child(status)
                        .child(action(
                            "retry-sub",
                            IconName::RefreshCw,
                            "Retry",
                            |store, id, cx| store.retry_transcription(id, cx),
                        ))
                        .child(action(
                            "remove-sub",
                            IconName::X,
                            "Remove",
                            |store, id, cx| store.remove_transcription(id, cx),
                        ))
                        .into_any_element(),
                };

                v_flex()
                    .p_2()
                    .gap_1()
                    .child(
                        div()
                            .w_full()
                            .truncate()
                            .text_center()
                            .text_color(colors.text)
                            .child(format!(
                                "Subtitles for {} ({})",
                                job.media.name,
                                transcribe::model_label(&job.model)
                            )),
                    )
                    .child(body)
            }))
            .children(transfers.into_iter().map(|transfer| {
                let id = transfer.id.clone();

                let remove = {
                    let store = store.clone();
                    let id = id.clone();

                    icon_button(SharedString::from(format!("remove-{id}")), IconName::X)
                        .tooltip("Remove")
                        .on_click(move |_, _, cx| {
                            store.update(cx, |store, cx| store.remove_transfer(&id, cx))
                        })
                };

                let body = if transfer.failed {
                    let store = store.clone();
                    let retry_id = id.clone();

                    h_flex()
                        .gap_2()
                        .items_center()
                        .child(div().text_color(colors.danger).child("Failed"))
                        .child(
                            icon_button(
                                SharedString::from(format!("retry-{id}")),
                                IconName::RefreshCw,
                            )
                            .tooltip("Retry")
                            .on_click(move |_, _, cx| {
                                store.update(cx, |store, cx| store.retry_transfer(&retry_id, cx))
                            }),
                        )
                        .child(remove)
                        .into_any_element()
                } else if transfer.completed {
                    h_flex()
                        .gap_2()
                        .items_center()
                        .child(div().text_color(colors.text).child("Completed"))
                        .child(remove)
                        .into_any_element()
                } else {
                    // `total` is 0 until the transfer reports its first progress.
                    let percent = if transfer.total > 0 {
                        transfer.loaded as f32 / transfer.total as f32 * 100.
                    } else {
                        0.
                    };

                    Progress::new(SharedString::from(format!("progress-{id}")))
                        .value(percent)
                        .into_any_element()
                };

                v_flex()
                    .p_2()
                    .gap_1()
                    .child(
                        div()
                            .w_full()
                            .truncate()
                            .text_center()
                            .text_color(colors.text)
                            .child(transfer.note.clone()),
                    )
                    .child(body)
            }))
            .into_any_element()
    }
}

// --------------------------------------------------------------- failed changes

pub fn open_failed_changes(store: &Entity<Store>, window: &mut Window, cx: &mut App) {
    let view = cx.new(|_| FailedChanges {
        store: store.clone(),
    });

    window.open_dialog(cx, move |dialog, _, _| {
        dialog
            .title("Failed changes")
            .w(px(520.))
            .child(view.clone())
    });
}

/// Changes the server rejected often enough that the queue gave up replaying them. They are
/// kept rather than deleted so the user can see what was lost and decide: retry, once
/// whatever was wrong with the server or the app version has been sorted, or discard.
pub struct FailedChanges {
    store: Entity<Store>,
}

impl Render for FailedChanges {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();
        let state = self.store.read(cx);
        let failed = state.failed_mutations();

        if failed.is_empty() {
            return div()
                .text_color(colors.text)
                .child("Nothing has failed to sync.")
                .into_any_element();
        }

        let rows: Vec<_> = failed
            .iter()
            .map(|mutation| {
                let id = mutation.id.clone();
                let target = state.describe_mutation(mutation);
                let label = gql::mutation_label(&mutation.op);
                let attempts = mutation.attempts as usize;

                // Entries queued by builds before `createdAt` existed have no age to show.
                let age = if mutation.created_at.is_empty() {
                    String::new()
                } else {
                    format!("Made {} · ", from_now(&mutation.created_at))
                };

                let retry = {
                    let store = store.clone();
                    let id = id.clone();
                    move |_: &gpui_kit::ClickEvent, _: &mut Window, cx: &mut App| {
                        store.update(cx, |store, cx| store.retry_failed_mutation(&id, cx))
                    }
                };

                let discard = {
                    let store = store.clone();
                    let id = id.clone();
                    move |_: &gpui_kit::ClickEvent, _: &mut Window, cx: &mut App| {
                        store.update(cx, |store, cx| store.discard_failed_mutation(&id, cx))
                    }
                };

                h_flex()
                    .items_start()
                    .gap_2()
                    .p_2()
                    .rounded_sm()
                    .bg(colors.overlay)
                    .child(
                        v_flex()
                            .flex_1()
                            .min_w_0()
                            .child(div().text_color(colors.text).child(if target.is_empty() {
                                label.to_string()
                            } else {
                                format!("{label} — {target}")
                            }))
                            .child(
                                div()
                                    .truncate()
                                    .text_sm()
                                    .text_color(colors.danger)
                                    .child(Store::mutation_error(mutation)),
                            )
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(colors.text_muted)
                                    .child(format!("{age}{attempts} attempt{}", plural(attempts))),
                            ),
                    )
                    .child(
                        icon_button(
                            SharedString::from(format!("retry-{id}")),
                            IconName::RefreshCw,
                        )
                        .tooltip("Retry")
                        .on_click(retry),
                    )
                    .child(
                        icon_button(SharedString::from(format!("discard-{id}")), IconName::Trash)
                            .tooltip("Discard")
                            .on_click(discard),
                    )
            })
            .collect();

        v_flex()
            .gap_3()
            .child(div().text_sm().text_color(colors.text_muted).child(
                "These edits never reached the server. They are still applied on this device only.",
            ))
            .child(
                v_flex()
                    .id("failed-changes")
                    .gap_2()
                    .max_h(px(360.))
                    .overflow_y_scroll()
                    .children(rows),
            )
            .child(
                h_flex()
                    .gap_2()
                    .child(Button::new("retry-all").label("Retry all").on_click({
                        let store = store.clone();
                        move |_, _, cx| store.update(cx, |store, cx| store.retry_all_failed(cx))
                    }))
                    .child(
                        Button::new("discard-all")
                            .danger()
                            .label("Discard all")
                            .on_click(move |_, _, cx| {
                                store.update(cx, |store, cx| store.discard_all_failed(cx))
                            }),
                    ),
            )
            .into_any_element()
    }
}

// ----------------------------------------------------------- keyboard shortcuts

const SHORTCUTS: &[(&str, &[(&str, &str)])] = &[
    (
        "Playback",
        &[
            ("Space", "Play / pause"),
            ("←  /  →", "Seek back / forward 5 seconds"),
            ("Esc", "Leave full screen"),
            ("⌃⌘F", "Toggle full screen"),
            ("Click video", "Play / pause"),
            ("Right-click video", "Screenshot"),
        ],
    ),
    (
        "Media keys",
        &[
            ("⏯  (F8)", "Play / pause (also headphone buttons)"),
            ("⏭  (F9)", "Next track"),
            ("⏮  (F7)", "Previous track"),
            (
                "Control Center",
                "Play, pause, skip and scrub from Now Playing",
            ),
        ],
    ),
    (
        "Application",
        &[
            ("⌘O", "Open a media file"),
            ("⌘,", "Preferences"),
            ("⌘/", "This list"),
            ("⌘Q", "Quit"),
        ],
    ),
    (
        "Text and tag fields",
        &[
            ("Return", "Submit; in a tag field, add the tag"),
            ("⌫ on an empty tag field", "Remove the last tag"),
            ("↑  /  ↓", "Move through tag suggestions"),
            (",", "Split typed or pasted text into tags"),
        ],
    ),
];

/// Help > Keyboard Shortcuts.
pub fn open_shortcuts(window: &mut Window, cx: &mut App) {
    window.open_dialog(cx, |dialog, window, cx| {
        let colors = palette(cx);

        dialog.title("Keyboard Shortcuts").w(px(560.)).child(
            v_flex()
                .id("shortcuts")
                .gap_3()
                .max_h(window.viewport_size().height * 0.7)
                .overflow_y_scroll()
                .children(SHORTCUTS.iter().map(|(group, rows)| {
                    v_flex()
                        .gap_1()
                        .child(div().text_xs().text_color(colors.text_muted).child(*group))
                        .children(rows.iter().map(|(keys, action)| {
                            h_flex()
                                .gap_3()
                                .items_center()
                                .child(
                                    h_flex().w(px(190.)).flex_none().child(
                                        div()
                                            .px_1p5()
                                            .py_0p5()
                                            .rounded_sm()
                                            .border_1()
                                            .border_color(colors.separator)
                                            .text_sm()
                                            .text_color(colors.text)
                                            .child(*keys),
                                    ),
                                )
                                .child(div().text_sm().text_color(colors.text).child(*action))
                        }))
                })),
        )
    });
}
