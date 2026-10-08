//! "Find artwork online" (`AppArtworkSearchDialog.svelte`): search the cover-art sources
//! through the API and hand the chosen image back as a file.

use std::path::PathBuf;
use std::rc::Rc;

use base64::Engine as _;
use gpui_kit::assets::IconName;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::input::{InputEvent, InputState};
use gpui_kit::component::spinner::Spinner;
use gpui_kit::component::{Disableable as _, WindowExt as _, h_flex, v_flex};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    App, AppContext as _, Context, Entity, InteractiveElement as _, IntoElement,
    ParentElement as _, Render, SharedString, StatefulInteractiveElement as _, Styled as _,
    Subscription, Window, div, px,
};
use serde_json::{Value, json};

use crate::assets;
use crate::gql;
use crate::model::ArtworkCandidate;
use crate::settings::cache_dir;
use crate::store::Store;
use crate::ui::{artwork, field, icon_button, palette};
use crate::util::new_id;

fn source_label(source: &str) -> &str {
    match source {
        "itunes" => "Apple Music",
        "deezer" => "Deezer",
        "musicbrainz" => "Cover Art Archive",
        other => other,
    }
}

/// Write an image the API returned as a data URL (`fetchArtwork`) out as a file for the
/// uploader.
pub(super) fn save_data_url(data_url: &str) -> Option<PathBuf> {
    let (header, payload) = data_url.split_once(',')?;

    let ext = match header {
        h if h.contains("image/png") => "png",
        h if h.contains("image/webp") => "webp",
        _ => "jpg",
    };

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(payload)
        .ok()?;

    let dir = cache_dir().join("picked");
    std::fs::create_dir_all(&dir).ok()?;

    let path = dir.join(format!("cover-{}.{ext}", new_id()));
    std::fs::write(&path, bytes).ok()?;

    Some(path)
}

pub fn open(
    store: &Entity<Store>,
    album: String,
    artist: String,
    on_pick: impl Fn(PathBuf, &mut App) + 'static,
    window: &mut Window,
    cx: &mut App,
) {
    let view =
        cx.new(|cx| ArtworkSearch::new(store.clone(), album, artist, Rc::new(on_pick), window, cx));

    window.open_dialog(cx, move |dialog, _, _| {
        dialog
            .title("Find artwork online")
            .w(px(760.))
            .child(view.clone())
    });
}

pub struct ArtworkSearch {
    store: Entity<Store>,
    album: Entity<InputState>,
    artist: Entity<InputState>,
    results: Vec<ArtworkCandidate>,
    selected: Option<String>,
    searching: bool,
    saving: bool,
    error: String,
    on_pick: Rc<dyn Fn(PathBuf, &mut App)>,
    _subscriptions: Vec<Subscription>,
}

impl ArtworkSearch {
    fn new(
        store: Entity<Store>,
        album: String,
        artist: String,
        on_pick: Rc<dyn Fn(PathBuf, &mut App)>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        let album = cx.new(|cx| InputState::new(window, cx).default_value(album));
        let artist = cx.new(|cx| InputState::new(window, cx).default_value(artist));

        let on_enter = |this: &mut Self,
                        _: &Entity<InputState>,
                        event: &InputEvent,
                        _: &mut Window,
                        cx: &mut Context<Self>| {
            if matches!(event, InputEvent::PressEnter { .. }) {
                this.search(cx);
            }
        };

        let _subscriptions = vec![
            cx.subscribe_in(&album, window, on_enter),
            cx.subscribe_in(&artist, window, on_enter),
        ];

        let mut this = Self {
            store,
            album,
            artist,
            results: Vec::new(),
            selected: None,
            searching: false,
            saving: false,
            error: String::new(),
            on_pick,
            _subscriptions,
        };

        this.search(cx);
        this
    }

    fn search(&mut self, cx: &mut Context<Self>) {
        let album = self.album.read(cx).value().trim().to_string();
        let artist = self.artist.read(cx).value().trim().to_string();

        if album.is_empty() || self.searching {
            return;
        }

        self.searching = true;
        self.error.clear();
        self.selected = None;
        cx.notify();

        let view = cx.entity().downgrade();

        self.store.update(cx, |store, cx| {
            store.query(
                gql::FIND_ARTWORK,
                json!({
                    "album": album,
                    "artist": if artist.is_empty() { Value::Null } else { json!(artist) }
                }),
                cx,
                move |_, result, cx| {
                    view.update(cx, |this, cx| {
                        this.searching = false;

                        match result {
                            Ok(data) => {
                                this.results = serde_json::from_value(data["findArtwork"].clone())
                                    .unwrap_or_default();

                                if this.results.is_empty() {
                                    this.error = "No artwork found.".to_string();
                                }
                            }
                            Err(_) => {
                                this.results.clear();
                                this.error = "Artwork search failed.".to_string();
                            }
                        }

                        cx.notify();
                    })
                    .ok();
                },
            );
        });
    }

    // The API fetches the full-size image for us (the sources don't all allow hot-linking)
    // and returns it as a data URL; it is written out as a file for the uploader.
    fn confirm(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(url) = self.selected.clone() else {
            return;
        };

        if self.saving {
            return;
        }

        self.saving = true;
        self.error.clear();
        cx.notify();

        let view = cx.entity().downgrade();
        let window_handle = window.window_handle();

        self.store.update(cx, |store, cx| {
            store.query(
                gql::FETCH_ARTWORK,
                json!({ "url": url }),
                cx,
                move |_, result, cx| {
                    let file = result
                        .ok()
                        .and_then(|data| save_data_url(data["fetchArtwork"].as_str()?));

                    let picked = view
                        .update(cx, |this, cx| {
                            this.saving = false;

                            if file.is_none() {
                                this.error = "Couldn't download that artwork.".to_string();
                            }

                            cx.notify();
                            this.on_pick.clone()
                        })
                        .ok();

                    // This runs while the store is being updated, and the pick goes on to
                    // use the store itself, so it has to wait until the update is over.
                    if let (Some(file), Some(on_pick)) = (file, picked) {
                        cx.defer(move |cx| {
                            on_pick(file, cx);

                            let _ =
                                window_handle.update(cx, |_, window, cx| window.close_dialog(cx));
                        });
                    }
                },
            );
        });
    }
}

impl Render for ArtworkSearch {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();

        let tiles: Vec<_> = self
            .results
            .iter()
            .enumerate()
            .map(|(index, candidate)| {
                let url = candidate.url.clone();
                let selected = self.selected.as_ref() == Some(&url);
                let thumbnail = artwork(
                    &store,
                    Some(&candidate.thumbnail),
                    assets::UNKNOWN_COLLECTION,
                    150.,
                    window,
                    cx,
                );

                let source = source_label(&candidate.source).to_string();
                let detail = if candidate.size > 0. {
                    format!("{source} · {}px", candidate.size as u64)
                } else {
                    source
                };

                v_flex()
                    .id(("candidate", index))
                    .w(px(162.))
                    .gap_1()
                    .p_1p5()
                    .rounded_sm()
                    .cursor_pointer()
                    .border_2()
                    .border_color(if selected {
                        colors.text
                    } else {
                        gpui_kit::transparent_black().into()
                    })
                    .hover(|style| style.bg(colors.hover))
                    .on_click(
                        cx.listener(move |this, event: &gpui_kit::ClickEvent, window, cx| {
                            this.selected = Some(url.clone());
                            cx.notify();

                            // A double click picks and confirms in one go.
                            if event.click_count() > 1 {
                                this.confirm(window, cx);
                            }
                        }),
                    )
                    .child(thumbnail)
                    .child(
                        div()
                            .truncate()
                            .text_xs()
                            .text_color(colors.text)
                            .child(candidate.title.clone()),
                    )
                    .child(
                        div()
                            .truncate()
                            .text_xs()
                            .text_color(colors.text_muted)
                            .child(candidate.artist.clone()),
                    )
                    .child(
                        div()
                            .text_size(px(10.))
                            .text_color(colors.text_muted)
                            .child(detail),
                    )
            })
            .collect();

        v_flex()
            .gap_3()
            .child(
                h_flex()
                    .gap_2()
                    .items_end()
                    .child(div().flex_1().child(field("Album", &self.album, None, cx)))
                    .child(
                        div()
                            .flex_1()
                            .child(field("Artist", &self.artist, None, cx)),
                    )
                    .child(
                        icon_button("artwork-search", IconName::Search)
                            .disabled(self.searching)
                            .on_click(cx.listener(|this, _, _, cx| this.search(cx))),
                    ),
            )
            .child(
                div()
                    .id("artwork-results")
                    .h(window.viewport_size().height * 0.5)
                    .overflow_y_scroll()
                    .when(self.searching, |this| {
                        this.child(h_flex().size_full().justify_center().child(Spinner::new()))
                    })
                    .when(!self.searching && !self.error.is_empty(), |this| {
                        this.child(
                            div()
                                .p_2()
                                .text_sm()
                                .text_color(colors.text_muted)
                                .child(SharedString::from(self.error.clone())),
                        )
                    })
                    .when(!self.searching, |this| {
                        this.child(h_flex().flex_wrap().gap_3().p_1().children(tiles))
                    }),
            )
            .child(
                h_flex()
                    .justify_end()
                    .gap_2()
                    .items_center()
                    .when(self.saving, |this| this.child(Spinner::new()))
                    .child(
                        Button::new("artwork-use")
                            .primary()
                            .label("Use artwork")
                            .disabled(self.selected.is_none() || self.saving)
                            .on_click(cx.listener(|this, _, window, cx| this.confirm(window, cx))),
                    ),
            )
    }
}
