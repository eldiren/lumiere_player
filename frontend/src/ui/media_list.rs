//! The media list for the current screen (`AppMediaList.svelte`): subheader actions, a
//! virtualised list of rows, paging, selection and drag-to-reorder.

use std::collections::HashSet;
use std::rc::Rc;
use std::time::Duration;

use gpui_kit::assets::IconName;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::scroll::ScrollableElement as _;
use gpui_kit::component::spinner::Spinner;
use gpui_kit::component::{
    Disableable as _, Sizable as _, VirtualListScrollHandle, h_flex, v_flex, v_virtual_list,
};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    AppContext as _, Context, Entity, InteractiveElement as _, IntoElement, ParentElement as _,
    Pixels, Render, ScrollStrategy, Size, StatefulInteractiveElement as _, Styled as _,
    Subscription, Window, div, px, size,
};

use super::{RowOptions, dialogs, icon_button, media_menu, media_row, palette};
use crate::model::{ID_QUICK_PLAY, ID_TRASH, Media, media_type};
use crate::store::{Store, StoreEvent};

const ROW_HEIGHT: f32 = 74.;
const DISK_HEADER_HEIGHT: f32 = 28.;

#[derive(Clone)]
struct DragRow {
    id: String,
    name: String,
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

pub struct MediaList {
    store: Entity<Store>,
    scroll: VirtualListScrollHandle,
    show_select: bool,
    selected: HashSet<String>,
    highlighted: Option<String>,
    screen_serial: u64,
    _subscriptions: Vec<Subscription>,
}

impl MediaList {
    pub fn new(store: Entity<Store>, cx: &mut Context<Self>) -> Self {
        let _subscriptions = vec![cx.subscribe(&store, |this, _, event, cx| {
            if let StoreEvent::Reveal(id) = event {
                this.reveal(id.clone(), cx);
            }
        })];

        Self {
            store,
            scroll: VirtualListScrollHandle::new(),
            show_select: false,
            selected: HashSet::new(),
            highlighted: None,
            screen_serial: 0,
            _subscriptions,
        }
    }

    // Scroll to and briefly highlight the "Show in Collection" target.
    fn reveal(&mut self, id: String, cx: &mut Context<Self>) {
        let index = self
            .store
            .read(cx)
            .screen_items()
            .iter()
            .position(|m| m.id == id);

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

    fn drop_on(&mut self, dragged: &DragRow, target_id: &str, cx: &mut Context<Self>) {
        if dragged.id == target_id {
            return;
        }

        self.store.update(cx, |store, cx| {
            let playlist = store.screen().playlist.clone();
            let ids = store.screen().ids.clone();

            let (Some(source), Some(destination)) = (
                ids.iter().position(|id| *id == dragged.id),
                ids.iter().position(|id| id == target_id),
            ) else {
                return;
            };

            if playlist.id == ID_QUICK_PLAY {
                store.reorder_quick_play(&dragged.id, destination, cx);
                return;
            }

            // The row dropped on supplies the fractional-index key to land beside.
            let order = store.db.get(target_id).and_then(|target| {
                target
                    .parents
                    .iter()
                    .find(|p| p.parent.id == playlist.id)
                    .map(|p| p.order.clone())
            });

            if let Some(order) = order {
                store.reorder_playlist(&playlist, &dragged.id, &order, source < destination, cx);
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
                        div().px_2().child(Spinner::new().small()).into_any_element()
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
                        this.child(Button::new("select-all").small().label("Select All").on_click(
                            cx.listener(|this, _, _, cx| {
                                this.selected = this
                                    .store
                                    .read(cx)
                                    .screen_items()
                                    .iter()
                                    .map(|m| m.id.clone())
                                    .collect();
                                cx.notify();
                            }),
                        ))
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
                        Button::new("toggle-select")
                            .small()
                            .label(if show_select { "Cancel" } else { "Select" })
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.show_select = !this.show_select;
                                this.selected.clear();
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
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);

        // A different screen starts with a clean selection and at the top.
        let serial = self.store.read(cx).screen().serial;
        if serial != self.screen_serial {
            self.screen_serial = serial;
            self.selected.clear();
            self.show_select = false;
            self.scroll = VirtualListScrollHandle::new();
        }

        let (count, is_album, heads) = {
            let state = self.store.read(cx);
            let items = state.screen_items();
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
                    let height = ROW_HEIGHT + if head.is_some() { DISK_HEADER_HEIGHT } else { 0. };
                    size(px(100.), px(height))
                })
                .collect(),
        );

        let heads = Rc::new(heads);

        let list = if count == 0 {
            div()
                .p_4()
                .text_color(colors.text)
                .child("No Media")
                .into_any_element()
        } else {
            v_virtual_list(
                cx.entity().clone(),
                "media-list",
                sizes,
                move |this, range, window, cx| {
                    let colors = palette(cx);
                    let store = this.store.clone();

                    // The end of the list scrolling into view pages in the next slice.
                    if range.end + 2 >= count {
                        let store = store.clone();
                        window.on_next_frame(move |_, cx| {
                            store.update(cx, |store, cx| store.load_more(cx))
                        });
                    }

                    let (items, reorderable): (Vec<Media>, bool) = {
                        let state = store.read(cx);
                        let kind = state.screen().playlist.media_type;

                        (
                            state
                                .screen_items()
                                .into_iter()
                                .skip(range.start)
                                .take(range.len())
                                .cloned()
                                .collect(),
                            matches!(kind, media_type::PLAYLIST | media_type::COLLECTION),
                        )
                    };

                    items
                        .into_iter()
                        .enumerate()
                        .map(|(offset, media)| {
                            let index = range.start + offset;
                            let id = media.id.clone();

                            let on_select = cx.listener({
                                let id = id.clone();
                                move |this, checked: &bool, _, cx| {
                                    if *checked {
                                        this.selected.insert(id.clone());
                                    } else {
                                        this.selected.remove(&id);
                                    }
                                    cx.notify();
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
                                let dragged = DragRow {
                                    id: id.clone(),
                                    name: media.name.clone(),
                                };

                                row = row
                                    .on_drag(dragged, |dragged, _, _, cx| {
                                        cx.new(|_| DragPreview {
                                            name: dragged.name.clone(),
                                        })
                                    })
                                    .drag_over::<DragRow>(move |style, _, _, _| {
                                        style.border_t_2().border_color(colors.accent)
                                    })
                                    .on_drop(cx.listener(move |this, dragged: &DragRow, _, cx| {
                                        this.drop_on(dragged, &id, cx)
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

        v_flex()
            .size_full()
            .child(self.subheader(cx))
            .child(
                div()
                    .relative()
                    .flex_1()
                    .min_h_0()
                    .child(list)
                    .vertical_scrollbar(&self.scroll),
            )
    }
}
