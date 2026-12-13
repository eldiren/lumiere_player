//! The media list for the current screen (`AppMediaList.svelte`): subheader actions, a
//! virtualised list of rows, paging, selection, drag-to-reorder and a local filter.

use std::collections::HashSet;
use std::rc::Rc;
use std::time::Duration;

use gpui_kit::assets::IconName;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::component::scroll::ScrollableElement as _;
use gpui_kit::component::spinner::Spinner;
use gpui_kit::component::{
    Disableable as _, Icon, Sizable as _, VirtualListScrollHandle, h_flex, v_flex, v_virtual_list,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    App, AppContext as _, ClickEvent, Context, Entity, InteractiveElement as _, IntoElement,
    ParentElement as _, Pixels, Render, ScrollStrategy, Size, StatefulInteractiveElement as _,
    Styled as _, Subscription, Window, div, px, size,
};
use nucleo_matcher::pattern::{AtomKind, CaseMatching, Normalization, Pattern};
use nucleo_matcher::{Config, Matcher, Utf32Str};

use super::{RowOptions, dialogs, icon_button, media_menu, media_row, palette};
use crate::model::{ID_ALBUMS, ID_LIBRARY, ID_QUICK_PLAY, ID_TRASH, Media, media_type};
use crate::store::{Store, StoreEvent};

const ROW_HEIGHT: f32 = 74.;
const DISK_HEADER_HEIGHT: f32 = 28.;

/// What a row drag carries. Dragging a selected row in selection mode moves the whole
/// selection; any other row moves on its own.
#[derive(Clone)]
struct DragRow {
    id: String,
    /// Index of the dragged row in `screen_items()`; whether the drop lands before or after
    /// its target follows the direction of the drag.
    index: usize,
    label: String,
}

struct DragPreview {
    name: String,
}

impl Render for DragPreview {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);

        div()
            .px_3()
            .py_1()
            .rounded_md()
            .bg(colors.chrome)
            .text_color(colors.text)
            .child(self.name.clone())
    }
}

/// The text a row is filtered on: its name and the tags shown on or behind it.
fn filter_haystack(media: &Media, out: &mut String) {
    out.clear();
    out.push_str(&media.name);

    for key in ["artist", "albumArtist", "album", "genre"] {
        out.push('\n');
        out.push_str(&media.meta_str(key));
    }

    for tag in &media.tags {
        out.push('\n');
        out.push_str(tag);
    }
}

pub struct MediaList {
    store: Entity<Store>,
    scroll: VirtualListScrollHandle,
    show_select: bool,
    selected: HashSet<String>,
    /// The last row clicked without Shift: the fixed end of a Shift-click range.
    anchor: Option<String>,
    highlighted: Option<String>,
    screen_serial: u64,
    /// The filter box; its words narrow the rows shown, each matched case- and
    /// accent-insensitively anywhere in the row's name, artist, album, genre or tags.
    query: Entity<InputState>,
    filter: Pattern,
    matcher: Matcher,
    /// The filter box needs a window to be emptied, so clearing it waits for the next render.
    clear_query: bool,
    _subscriptions: Vec<Subscription>,
}

impl MediaList {
    pub fn new(store: Entity<Store>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let query = cx.new(|cx| InputState::new(window, cx).placeholder("Filter"));

        let _subscriptions = vec![
            cx.subscribe(&store, |this, _, event, cx| {
                if let StoreEvent::Reveal(id) = event {
                    this.reveal(id.clone(), cx);
                }
            }),
            cx.subscribe(&query, |this, input, event: &InputEvent, cx| {
                if matches!(event, InputEvent::Change) {
                    let query = input.read(cx).value().to_string();
                    this.set_filter(&query, cx);
                }
            }),
        ];

        Self {
            store,
            scroll: VirtualListScrollHandle::new(),
            show_select: false,
            selected: HashSet::new(),
            anchor: None,
            highlighted: None,
            screen_serial: 0,
            query,
            filter: Pattern::default(),
            matcher: Matcher::new(Config::DEFAULT),
            clear_query: false,
            _subscriptions,
        }
    }

    fn set_filter(&mut self, query: &str, cx: &mut Context<Self>) {
        // Substring (not fuzzy) atoms: every word must appear somewhere in the row, in any
        // order. Ignore case outright, and fold accents unless the word itself has them.
        self.filter = Pattern::new(
            query,
            CaseMatching::Ignore,
            Normalization::Smart,
            AtomKind::Substring,
        );
        self.scroll.scroll_to_item(0, ScrollStrategy::Top);
        cx.notify();
    }

    fn is_filtering(&self) -> bool {
        !self.filter.atoms.is_empty()
    }

    fn reset_filter(&mut self) {
        if self.is_filtering() {
            self.filter = Pattern::default();
            self.clear_query = true;
        }
    }

    /// Indices into `screen_items()` of the rows that pass the filter, in list order.
    fn visible_rows(&mut self, cx: &App) -> Vec<usize> {
        let items = self.store.read(cx).screen_items();

        if !self.is_filtering() {
            return (0..items.len()).collect();
        }

        let mut haystack = String::new();
        let mut chars = Vec::new();

        items
            .iter()
            .enumerate()
            .filter(|(_, media)| {
                filter_haystack(media, &mut haystack);
                self.filter
                    .score(Utf32Str::new(&haystack, &mut chars), &mut self.matcher)
                    .is_some()
            })
            .map(|(index, _)| index)
            .collect()
    }

    // Scroll to and briefly highlight the "Show in Collection" target.
    fn reveal(&mut self, id: String, cx: &mut Context<Self>) {
        let position = |this: &mut Self, cx: &mut Context<Self>| {
            let items = this.store.read(cx).screen_items();
            let rows = this.visible_rows(cx);
            rows.iter()
                .position(|&i| items.get(i).is_some_and(|m| m.id == id))
        };

        // A filter that hides the target gives way to it.
        let index = match position(self, cx) {
            Some(index) => Some(index),
            None if self.is_filtering() => {
                self.reset_filter();
                position(self, cx)
            }
            None => None,
        };

        let Some(index) = index else { return };

        self.scroll.scroll_to_item(index, ScrollStrategy::Center);
        self.highlighted = Some(id.clone());
        cx.notify();

        cx.spawn(async move |this, cx| {
            cx.background_executor().timer(Duration::from_secs(2)).await;

            this.update(cx, |this, cx| {
                if this.highlighted.as_ref() == Some(&id) {
                    this.highlighted = None;
                    cx.notify();
                }
            })
            .ok();
        })
        .detach();
    }

    fn selected_media(&self, cx: &Context<Self>) -> Vec<Media> {
        self.store
            .read(cx)
            .screen_items()
            .into_iter()
            .filter(|m| self.selected.contains(&m.id))
            .cloned()
            .collect()
    }

    /// Selection-mode click: a plain click selects just this row, Cmd (macOS) / Ctrl
    /// (Windows, Linux) adds it to or takes it out of the selection, and Shift selects the
    /// visible rows from the last clicked one through this one.
    fn click_row(&mut self, id: &str, event: &ClickEvent, cx: &mut Context<Self>) {
        let modifiers = event.modifiers();

        let range = self
            .anchor
            .clone()
            .filter(|_| modifiers.shift)
            .and_then(|anchor| {
                let rows = self.visible_rows(cx);
                let items = self.store.read(cx).screen_items();
                let ids: Vec<&str> = rows
                    .iter()
                    .filter_map(|&i| items.get(i))
                    .map(|m| m.id.as_str())
                    .collect();
                let from = ids.iter().position(|row| *row == anchor)?;
                let to = ids.iter().position(|row| *row == id)?;

                Some(
                    ids[from.min(to)..=from.max(to)]
                        .iter()
                        .map(|row| row.to_string())
                        .collect::<Vec<_>>(),
                )
            });

        if let Some(range) = range {
            if !modifiers.secondary() {
                self.selected.clear();
            }
            self.selected.extend(range);
        } else if modifiers.secondary() {
            if !self.selected.remove(id) {
                self.selected.insert(id.to_string());
            }
            self.anchor = Some(id.to_string());
        } else {
            self.selected.clear();
            self.selected.insert(id.to_string());
            self.anchor = Some(id.to_string());
        }

        cx.notify();
    }

    /// The rows a drag of `dragged` moves, in list order.
    fn drag_block(&self, dragged: &DragRow, cx: &App) -> Vec<String> {
        if !(self.show_select && self.selected.contains(&dragged.id)) {
            return vec![dragged.id.clone()];
        }

        self.store
            .read(cx)
            .screen()
            .ids
            .iter()
            .filter(|id| self.selected.contains(*id))
            .cloned()
            .collect()
    }

    fn drop_on(
        &mut self,
        dragged: &DragRow,
        target_id: &str,
        target_index: usize,
        cx: &mut Context<Self>,
    ) {
        let block = self.drag_block(dragged, cx);

        // Dropping onto one of the rows being moved goes nowhere.
        if block.iter().any(|id| id == target_id) {
            return;
        }

        let after = dragged.index < target_index;

        self.store.update(cx, |store, cx| {
            let playlist = store.screen().playlist.clone();

            if playlist.id == ID_QUICK_PLAY {
                store.reorder_quick_play(&block, target_id, after, cx);
            } else {
                store.reorder_playlist(&playlist, &block, target_id, after, cx);
            }
        });
    }

    fn subheader(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();
        let state = self.store.read(cx);
        let screen = state.screen();

        let online = state.online;
        let depth = state.screens.len();
        let name = screen.playlist.name.clone();
        let fetching = screen.fetching;
        let syncing = screen.syncing;
        let is_trash = screen.playlist.id == ID_TRASH;
        let is_admin = state.user.is_admin;
        let empty = state.screen_items().is_empty();
        let head = state.media_list_head.clone();
        let show_select = self.show_select;

        let act = |action: fn(&mut Store, &mut Context<Store>)| {
            let store = store.clone();
            move |_: &gpui_kit::ClickEvent, _: &mut Window, cx: &mut gpui_kit::App| {
                store.update(cx, |store, cx| action(store, cx))
            }
        };

        h_flex()
            .flex_none()
            .w_full()
            .p_2()
            .gap_2()
            .justify_between()
            .bg(colors.subheader)
            .child(
                h_flex()
                    .gap_2()
                    .items_center()
                    .min_w_0()
                    .when(depth > 1, |this| {
                        this.child(
                            Button::new("back")
                                .small()
                                .label("Back")
                                .on_click(act(Store::nav_prev)),
                        )
                    })
                    .child(div().truncate().text_color(colors.text).child(name))
                    .child(
                        icon_button("refresh-screen", IconName::RefreshCw)
                            .disabled(!online)
                            .on_click(act(Store::refresh_screen)),
                    )
                    .child(icon_button("screen-menu", IconName::Menu).on_click({
                        let store = store.clone();
                        move |_, window, cx| {
                            media_menu::open(&store, head.clone().into_iter().collect(), window, cx)
                        }
                    }))
                    .child(if syncing {
                        div()
                            .px_2()
                            .child(Spinner::new().small())
                            .into_any_element()
                    } else {
                        icon_button("sync-screen", IconName::CloudSync)
                            .disabled(!online)
                            .tooltip("Sync the whole list")
                            .on_click(act(Store::sync_screen))
                            .into_any_element()
                    })
                    .child(
                        icon_button("download-all", IconName::CloudDownload)
                            .tooltip("Download all for offline")
                            .on_click(act(Store::download_all)),
                    )
                    .when(fetching, |this| this.child(Spinner::new()))
                    .when(show_select, |this| {
                        this.child(
                            Button::new("select-all")
                                .small()
                                .label("Select All")
                                .on_click(
                                    // Only what the filter leaves on screen.
                                    cx.listener(|this, _, _, cx| {
                                        let rows = this.visible_rows(cx);
                                        let items = this.store.read(cx).screen_items();
                                        this.selected = rows
                                            .into_iter()
                                            .filter_map(|i| items.get(i))
                                            .map(|m| m.id.clone())
                                            .collect();
                                        cx.notify();
                                    }),
                                ),
                        )
                    }),
            )
            .child(
                h_flex()
                    .gap_2()
                    .items_center()
                    .flex_none()
                    .when(is_trash && show_select, |this| {
                        this.child(
                            Button::new("restore")
                                .small()
                                .success()
                                .label("Restore")
                                .on_click(cx.listener(|this, _, _, cx| {
                                    let ids: Vec<String> = this.selected.drain().collect();

                                    if !ids.is_empty() {
                                        this.store
                                            .update(cx, |store, cx| store.restore_media(ids, cx));
                                    }

                                    this.show_select = false;
                                    cx.notify();
                                })),
                        )
                    })
                    .when(is_trash && is_admin, |this| {
                        this.child(
                            Button::new("empty-trash")
                                .small()
                                .danger()
                                .label("Empty Trash")
                                .disabled(empty)
                                .on_click(act(Store::empty_trash)),
                        )
                    })
                    .child(
                        Input::new(&self.query)
                            .small()
                            .w(px(200.))
                            .cleanable(true)
                            .prefix(Icon::new(IconName::Search).small()),
                    )
                    .child(
                        Button::new("toggle-select")
                            .small()
                            .label(if show_select { "Cancel" } else { "Select" })
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.show_select = !this.show_select;
                                this.selected.clear();
                                this.anchor = None;
                                cx.notify();
                            })),
                    )
                    .when(show_select && !is_trash, |this| {
                        this.child(
                            icon_button("selection-info", IconName::EllipsisVertical).on_click(
                                cx.listener(|this, _, window, cx| {
                                    let media = this.selected_media(cx);

                                    if !media.is_empty() {
                                        dialogs::edit::open(&this.store, media, window, cx);
                                    }
                                }),
                            ),
                        )
                    }),
            )
    }
}

impl Render for MediaList {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);

        // A different screen starts with a clean selection, no filter and at the top.
        let serial = self.store.read(cx).screen().serial;
        if serial != self.screen_serial {
            self.screen_serial = serial;
            self.selected.clear();
            self.anchor = None;
            self.show_select = false;
            self.scroll = VirtualListScrollHandle::new();
            self.reset_filter();
        }

        if std::mem::take(&mut self.clear_query) {
            self.query
                .update(cx, |input, cx| input.set_value("", window, cx));
        }

        let filtering = self.is_filtering();
        let rows = Rc::new(self.visible_rows(cx));

        let (count, is_album, heads) = {
            let state = self.store.read(cx);
            let all = state.screen_items();
            let items: Vec<&Media> = rows.iter().filter_map(|&i| all.get(i).copied()).collect();
            let is_album = state.screen().playlist.media_type == media_type::ALBUM;

            // Albums get a heading wherever the disk number changes.
            let mut heads: Vec<Option<String>> = Vec::with_capacity(items.len());
            let mut last_disk = -1;

            for media in &items {
                let disk = media.meta_i64("diskNumber").filter(|_| is_album);

                heads.push(match disk {
                    Some(disk) if disk != last_disk => {
                        last_disk = disk;
                        let name = media.meta_str("diskName");
                        Some(if name.is_empty() {
                            format!("Disk {disk}")
                        } else {
                            name
                        })
                    }
                    _ => None,
                });
            }

            (items.len(), is_album, heads)
        };

        let sizes: Rc<Vec<Size<Pixels>>> = Rc::new(
            heads
                .iter()
                .map(|head| {
                    let height = ROW_HEIGHT
                        + if head.is_some() {
                            DISK_HEADER_HEIGHT
                        } else {
                            0.
                        };
                    size(px(100.), px(height))
                })
                .collect(),
        );

        let heads = Rc::new(heads);

        let list = if count == 0 {
            div()
                .p_4()
                .text_color(colors.text)
                .child(if filtering { "No Matches" } else { "No Media" })
                .into_any_element()
        } else {
            v_virtual_list(
                cx.entity().clone(),
                "media-list",
                sizes,
                move |this, range, window, cx| {
                    let colors = palette(cx);
                    let store = this.store.clone();

                    // The end of the list scrolling into view pages in the next slice. A
                    // filter only searches what is already loaded, so it never pages.
                    if !filtering && range.end + 2 >= count {
                        let store = store.clone();
                        window.on_next_frame(move |_, cx| {
                            store.update(cx, |store, cx| store.load_more(cx))
                        });
                    }

                    let (items, reorderable): (Vec<Media>, bool) = {
                        let state = store.read(cx);
                        let playlist = &state.screen().playlist;

                        // Only hand-ordered lists: never an album (track order), a smart
                        // playlist (its rules decide) or the virtual Library/Albums/Trash.
                        let reorderable = matches!(
                            playlist.media_type,
                            media_type::PLAYLIST | media_type::COLLECTION
                        ) && ![ID_LIBRARY, ID_ALBUMS, ID_TRASH]
                            .contains(&playlist.id.as_str())
                            && !state.db.get(&playlist.id).is_some_and(|m| m.smart);

                        let all = state.screen_items();

                        (
                            rows.get(range.clone())
                                .unwrap_or_default()
                                .iter()
                                .filter_map(|&i| all.get(i).map(|m| (*m).clone()))
                                .collect(),
                            reorderable,
                        )
                    };

                    items
                        .into_iter()
                        .enumerate()
                        .map(|(offset, media)| {
                            let index = range.start + offset;
                            let item_index = rows.get(index).copied().unwrap_or(index);
                            let id = media.id.clone();

                            let on_select = cx.listener({
                                let id = id.clone();
                                move |this, event: &ClickEvent, _, cx| {
                                    this.click_row(&id, event, cx)
                                }
                            });

                            let mut row = media_row(
                                &store,
                                &media,
                                RowOptions {
                                    show_select: this.show_select,
                                    selected: this.selected.contains(&id),
                                    track_number: is_album,
                                    highlighted: this.highlighted.as_ref() == Some(&id),
                                },
                                Some(Box::new(on_select)),
                                window,
                                cx,
                            )
                            .h(px(ROW_HEIGHT));

                            if reorderable {
                                let count = if this.show_select && this.selected.contains(&id) {
                                    this.selected.len()
                                } else {
                                    1
                                };

                                let dragged = DragRow {
                                    id: id.clone(),
                                    index: item_index,
                                    label: if count > 1 {
                                        format!("{count} items")
                                    } else {
                                        media.name.clone()
                                    },
                                };

                                row = row
                                    .on_drag(dragged, |dragged, _, _, cx| {
                                        cx.new(|_| DragPreview {
                                            name: dragged.label.clone(),
                                        })
                                    })
                                    // The accent line marks the side the rows will land on.
                                    .drag_over::<DragRow>(move |style, dragged, _, _| {
                                        if dragged.index < item_index {
                                            style.border_b_2().border_color(colors.accent)
                                        } else {
                                            style.border_t_2().border_color(colors.accent)
                                        }
                                    })
                                    .on_drop(cx.listener(move |this, dragged: &DragRow, _, cx| {
                                        this.drop_on(dragged, &id, item_index, cx)
                                    }));
                            }

                            v_flex()
                                .w_full()
                                .when_some(heads.get(index).cloned().flatten(), |this, head| {
                                    this.child(
                                        div()
                                            .h(px(DISK_HEADER_HEIGHT))
                                            .px_2()
                                            .text_color(colors.text)
                                            .child(head),
                                    )
                                })
                                .child(row)
                        })
                        .collect::<Vec<_>>()
                },
            )
            .track_scroll(&self.scroll)
            .into_any_element()
        };

        v_flex().size_full().child(self.subheader(cx)).child(
            div()
                .relative()
                .flex_1()
                .min_h_0()
                .child(list)
                .vertical_scrollbar(&self.scroll),
        )
    }
}
