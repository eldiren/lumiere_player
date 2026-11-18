//! The header bar (`Nav.svelte`): profile, sign-out, sync status, new playlist, search and
//! the transfers drawer.

use std::time::Duration;

use gpui_kit::assets::IconName;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::checkbox::Checkbox;
use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::component::popover::Popover;
use gpui_kit::component::select::{Select, SelectState};
use gpui_kit::component::spinner::Spinner;
use gpui_kit::component::{Icon, IndexPath, Sizable as _, h_flex, v_flex};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    Anchor, AppContext as _, Context, Entity, InteractiveElement as _, IntoElement,
    ParentElement as _, Render, ScrollHandle, SharedString, StatefulInteractiveElement as _,
    Styled as _, Subscription, Task, Window, div, img, px, white,
};

use super::{RowOptions, dialogs, field, icon_button, media_row, palette};
use crate::assets;
use crate::model::{Media, SmartRule, media_type};
use crate::store::Store;
use crate::util::plural;

// Typing pauses this long before a search goes out.
const SEARCH_DEBOUNCE: Duration = Duration::from_millis(1500);

/// The "Add Playlist or Collection" popover form.
pub struct AddPlaylistForm {
    store: Entity<Store>,
    kind: Entity<SelectState<Vec<SharedString>>>,
    name: Entity<InputState>,
    smart: bool,
    rules: Vec<SmartRule>,
}

impl AddPlaylistForm {
    fn new(store: Entity<Store>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        Self {
            store,
            kind: cx.new(|cx| {
                SelectState::new(
                    vec!["Playlist".into(), "Collection".into()],
                    Some(IndexPath::default()),
                    window,
                    cx,
                )
            }),
            name: cx.new(|cx| InputState::new(window, cx)),
            smart: false,
            rules: Vec::new(),
        }
    }

    fn submit(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let name = self.name.read(cx).value().to_string();
        if name.trim().is_empty() {
            return;
        }

        let kind = match self.kind.read(cx).selected_value().map(|v| v.as_ref()) {
            Some("Collection") => media_type::COLLECTION,
            _ => media_type::PLAYLIST,
        };

        let smart = self.smart;
        let rules = std::mem::take(&mut self.rules);

        self.store.update(cx, |store, cx| {
            store.add_playlist(&name, kind, smart, rules, cx)
        });

        self.smart = false;
        self.name
            .update(cx, |input, cx| input.set_value("", window, cx));
        cx.notify();
    }
}

impl Render for AddPlaylistForm {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);

        v_flex()
            .w(px(240.))
            .gap_2()
            .child(
                v_flex()
                    .gap_1()
                    .child(div().text_sm().text_color(colors.text).child("Type"))
                    .child(Select::new(&self.kind)),
            )
            .child(field("Name", &self.name, None, cx))
            .child(
                h_flex()
                    .justify_between()
                    .items_center()
                    .gap_2()
                    .child(
                        Checkbox::new("playlist-smart")
                            .label("Smart")
                            .checked(self.smart)
                            .on_change(cx.listener(|this, checked: &bool, _, cx| {
                                this.smart = *checked;
                                cx.notify();
                            })),
                    )
                    .when(self.smart, |this| {
                        this.child(
                            Button::new("playlist-rules")
                                .ghost()
                                .small()
                                .icon(Icon::new(IconName::Settings))
                                .label(if self.rules.is_empty() {
                                    "Add rules"
                                } else {
                                    "Edit rules"
                                })
                                .on_click(cx.listener(|this, _, window, cx| {
                                    let form = cx.entity().downgrade();

                                    dialogs::smart::open(
                                        "New Smart Playlist",
                                        this.rules.clone(),
                                        move |rules, _, cx| {
                                            form.update(cx, |form, cx| {
                                                form.rules = rules;
                                                cx.notify();
                                            })
                                            .ok();
                                        },
                                        window,
                                        cx,
                                    );
                                })),
                        )
                    }),
            )
            .child(
                Button::new("playlist-add")
                    .label("Add")
                    .on_click(cx.listener(|this, _, window, cx| this.submit(window, cx))),
            )
    }
}

/// The search popover: a debounced query box over a paged result list.
pub struct SearchPanel {
    store: Entity<Store>,
    input: Entity<InputState>,
    scroll: ScrollHandle,
    debounce: Option<Task<()>>,
    _subscriptions: Vec<Subscription>,
}

impl SearchPanel {
    fn new(store: Entity<Store>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let input = cx.new(|cx| InputState::new(window, cx).placeholder("Search"));

        let _subscriptions =
            vec![
                cx.subscribe_in(&input, window, |this, input, event: &InputEvent, _, cx| {
                    let query = input.read(cx).value().to_string();

                    match event {
                        InputEvent::Change => {
                            this.debounce = Some(cx.spawn(async move |this, cx| {
                                cx.background_executor().timer(SEARCH_DEBOUNCE).await;

                                this.update(cx, |this, cx| this.search(query, cx)).ok();
                            }));
                        }
                        InputEvent::PressEnter { .. } => {
                            this.debounce = None;
                            this.search(query, cx);
                        }
                        _ => {}
                    }
                }),
            ];

        Self {
            store,
            input,
            scroll: ScrollHandle::new(),
            debounce: None,
            _subscriptions,
        }
    }

    fn search(&mut self, query: String, cx: &mut Context<Self>) {
        self.store
            .update(cx, |store, cx| store.search_media(query, 0, cx));
    }
}

impl Render for SearchPanel {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();

        let (results, fetching): (Vec<Media>, bool) = {
            let state = self.store.read(cx);
            (
                state
                    .search
                    .ids
                    .iter()
                    .filter_map(|id| state.db.get(id))
                    .cloned()
                    .collect(),
                state.search.fetching,
            )
        };

        // Scrolled to the end of what is loaded: page in the next slice.
        let offset = self.scroll.offset();
        let max_offset = self.scroll.max_offset();
        if !results.is_empty() && -offset.y >= max_offset.y - px(24.) {
            let store = store.clone();
            window.on_next_frame(move |_, cx| store.update(cx, |store, cx| store.search_more(cx)));
        }

        let viewport = window.viewport_size();

        v_flex()
            .w(viewport.width * 0.55)
            .h(viewport.height * 0.4)
            .gap_2()
            .child(Input::new(&self.input).cleanable(true))
            .child(
                v_flex()
                    .id("search-results")
                    .flex_1()
                    .min_h_0()
                    .track_scroll(&self.scroll)
                    .overflow_y_scroll()
                    .when(results.is_empty() && !fetching, |this| {
                        this.child(div().p_4().text_color(colors.text).child("No results"))
                    })
                    .children(results.iter().map(|media| {
                        media_row(
                            &store,
                            media,
                            RowOptions {
                                show_select: false,
                                selected: false,
                                track_number: false,
                                highlighted: false,
                            },
                            None,
                            window,
                            cx,
                        )
                    }))
                    .when(fetching, |this| {
                        this.child(h_flex().justify_center().p_2().child(Spinner::new()))
                    }),
            )
    }
}

pub struct NavBar {
    store: Entity<Store>,
    add_playlist: Entity<AddPlaylistForm>,
    search: Entity<SearchPanel>,
}

impl NavBar {
    pub fn new(store: Entity<Store>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        Self {
            add_playlist: cx.new(|cx| AddPlaylistForm::new(store.clone(), window, cx)),
            search: cx.new(|cx| SearchPanel::new(store.clone(), window, cx)),
            store,
        }
    }
}

fn badge(count: usize) -> impl IntoElement {
    div()
        .absolute()
        .top(px(-4.))
        .right(px(-4.))
        .px_1()
        .rounded_full()
        .bg(gpui_kit::rgb(0xe7000b))
        .text_color(white())
        .text_size(px(10.))
        .child(count.to_string())
}

impl Render for NavBar {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();
        let state = self.store.read(cx);

        let username = state.user.username.clone();
        let online = state.online;
        let pending = state.pending_mutations();
        let failed = state.failed_mutations().len();
        let syncing = state.syncing_mutations;
        let transfers = state.transfers.len() + state.transcriptions.len();

        let act = |action: fn(&mut Store, &mut Context<Store>)| {
            let store = store.clone();
            move |_: &gpui_kit::ClickEvent, _: &mut Window, cx: &mut gpui_kit::App| {
                store.update(cx, |store, cx| action(store, cx))
            }
        };

        // Only shown when there is something to say: the connection is down, edits made
        // offline are still waiting, or some were rejected outright. Clicking opens the
        // failed-changes view when there is one to open, otherwise it retries the connection
        // immediately instead of waiting out the reconnect backoff.
        let status = (!online || pending > 0 || failed > 0).then(|| {
            let (icon, tooltip) = if failed > 0 {
                (
                    IconName::TriangleAlert,
                    format!(
                        "{failed} change{} couldn't be saved — click to review",
                        plural(failed)
                    ),
                )
            } else if !online {
                (
                    IconName::CloudOff,
                    format!("Offline — {pending} change{} waiting", plural(pending)),
                )
            } else if syncing {
                (IconName::RefreshCw, "Syncing offline changes…".to_string())
            } else {
                (
                    IconName::Cloud,
                    format!("{pending} change{} waiting to sync", plural(pending)),
                )
            };

            let store = store.clone();

            div()
                .relative()
                .child(
                    Button::new("sync-status")
                        .ghost()
                        .small()
                        .icon(Icon::new(icon).text_color(if failed > 0 {
                            colors.danger
                        } else {
                            colors.text
                        }))
                        .tooltip(tooltip)
                        .on_click(move |_, window, cx| {
                            if failed > 0 {
                                dialogs::open_failed_changes(&store, window, cx);
                            } else {
                                store.update(cx, |store, cx| store.check_connection(cx));
                            }
                        }),
                )
                .when(pending + failed > 0, |this| {
                    this.child(badge(pending + failed))
                })
        });

        h_flex()
            .flex_none()
            .w_full()
            .p_2p5()
            .justify_between()
            .items_center()
            .bg(colors.chrome)
            .child(
                h_flex()
                    .gap_1p5()
                    .items_center()
                    .child(img(assets::DEFAULT_PROFILE).size(px(32.)))
                    .child(div().text_color(colors.text).child(username))
                    .child(
                        icon_button("logout", IconName::LogOut)
                            .tooltip("Logout")
                            .on_click(act(Store::logout)),
                    )
                    .children(status)
                    .child(div().text_color(colors.text).child("|"))
                    .child(
                        Popover::new("add-playlist")
                            .anchor(Anchor::TopLeft)
                            .trigger(
                                icon_button("add-playlist-trigger", IconName::ListPlus)
                                    .tooltip("Add Playlist or Collection"),
                            )
                            .child(self.add_playlist.clone()),
                    )
                    .child(
                        icon_button("clear-store", IconName::LayersMinus)
                            .tooltip("Clear store")
                            .on_click(act(Store::reset_store)),
                    ),
            )
            .child(
                h_flex()
                    .gap_1p5()
                    .items_center()
                    .child(
                        Popover::new("search")
                            .anchor(Anchor::TopRight)
                            .trigger(icon_button("search-trigger", IconName::Search))
                            .child(self.search.clone()),
                    )
                    .child(
                        div()
                            .relative()
                            .child(icon_button("transfers", IconName::Info).on_click({
                                let store = store.clone();
                                move |_, window, cx| dialogs::open_transfers(&store, window, cx)
                            }))
                            .when(transfers > 0, |this| this.child(badge(transfers))),
                    ),
            )
    }
}
