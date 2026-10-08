//! The per-item drawer (`AppMediaMenu.svelte`): rating, queueing, downloads, navigation to
//! the album or a containing collection, delete, artwork and description.

use gpui_kit::assets::IconName;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::rating::Rating;
use gpui_kit::component::{Icon, Placement, Sizable as _, WindowExt as _, h_flex, v_flex};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    App, AppContext as _, Context, Entity, InteractiveElement as _, IntoElement,
    ParentElement as _, Render, SharedString, StatefulInteractiveElement as _, Styled as _, Window,
    div, px,
};

use super::{artwork, dialogs, fallback_art, palette};
use crate::model::{Media, PlaylistClient, media_type};
use crate::store::{ActiveView, Store};

pub fn open(store: &Entity<Store>, media: Vec<Media>, window: &mut Window, cx: &mut App) {
    store.update(cx, |store, cx| {
        store.edit_media = media;
        cx.notify();
    });

    let view = cx.new(|_| MediaMenu {
        store: store.clone(),
        collections_open: false,
    });

    window.open_sheet_at(Placement::Left, cx, move |sheet, _, _| {
        sheet.title("Media Menu").size(px(360.)).child(view.clone())
    });
}

pub struct MediaMenu {
    store: Entity<Store>,
    collections_open: bool,
}

impl MediaMenu {
    fn item(
        &self,
        id: &'static str,
        label: &'static str,
        disabled: bool,
        danger: bool,
        cx: &mut Context<Self>,
        action: impl Fn(&mut Self, &mut Window, &mut Context<Self>) + 'static,
    ) -> impl IntoElement {
        let colors = palette(cx);

        div()
            .id(id)
            .w_full()
            .p_4()
            .text_color(if danger { colors.danger } else { colors.text })
            .when(disabled, |this| this.opacity(0.4))
            .when(!disabled, |this| {
                this.cursor_pointer()
                    .hover(|style| style.bg(colors.hover))
                    .on_click(cx.listener(move |this, _, window, cx| action(this, window, cx)))
            })
            .child(label)
    }

    fn media(&self, cx: &App) -> Option<Media> {
        self.store
            .read(cx)
            .edit_media
            .first()
            .filter(|m| !m.id.is_empty())
            .cloned()
    }

    // Albums/playlists/collections own other media, so deleting one asks whether to also
    // delete its contents; leaves delete straight away.
    fn delete(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(media) = self.media(cx) else { return };
        let store = self.store.clone();

        window.close_sheet(cx);

        if !media.is_container() {
            store.update(cx, |store, cx| store.delete_media(vec![media.id], None, cx));
            return;
        }

        window.open_dialog(cx, move |dialog, _, _| {
            let choice = |id: &'static str, label: &'static str, children: Option<bool>| {
                let store = store.clone();
                let media_id = media.id.clone();

                Button::new(id)
                    .label(label)
                    .w_full()
                    .on_click(move |_, window, cx| {
                        if let Some(delete_children) = children {
                            store.update(cx, |store, cx| {
                                store.delete_media(
                                    vec![media_id.clone()],
                                    Some(delete_children),
                                    cx,
                                )
                            });
                        }
                        window.close_dialog(cx);
                    })
            };

            dialog
                .title(SharedString::from(format!("Delete “{}”", media.name)))
                .w(px(400.))
                .child(
                    v_flex()
                        .gap_2()
                        .child("Also delete everything inside it?")
                        .child(
                            choice("delete-all", "Delete it and its contents", Some(true)).danger(),
                        )
                        .child(choice(
                            "delete-only",
                            "Delete it only (keep contents)",
                            Some(false),
                        ))
                        .child(choice("delete-cancel", "Cancel", None).ghost()),
                )
        });
    }
}

impl Render for MediaMenu {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);

        let Some(media) = self.media(cx) else {
            return div()
                .text_color(colors.text)
                .child("No media selected")
                .into_any_element();
        };

        let store = self.store.clone();
        let is_admin = self.store.read(cx).user.is_admin;
        let is_local = !media.local_location.is_empty();
        let album = media
            .parents
            .iter()
            .find(|p| p.parent.media_type == media_type::ALBUM)
            .cloned();

        // Ratings are stored 0–100; the control shows five stars.
        let stars = ((media.rating / 100.) * 5.).round() as usize;

        let rating = {
            let store = store.clone();
            let id = media.id.clone();

            Rating::new("rating")
                .value(stars)
                .max(5)
                .on_click(move |value: &usize, _, cx| {
                    let rating = (*value as i64 * 100) / 5;
                    store.update(cx, |store, cx| store.change_rating(&id, rating, cx));
                })
        };

        let art: Vec<_> = media
            .artwork
            .iter()
            .map(|url| {
                artwork(
                    &store,
                    Some(url),
                    fallback_art(media.media_type),
                    160.,
                    window,
                    cx,
                )
            })
            .collect();

        v_flex()
            .size_full()
            .child(div().px_4().py_2().child(rating))
            .child(
                self.item("menu-quick-play", "Add To Quick Play", false, false, cx, {
                    let id = media.id.clone();
                    move |this, _, cx| {
                        this.store
                            .update(cx, |store, cx| store.add_quick_play(vec![id.clone()], cx))
                    }
                }),
            )
            .child(
                self.item("menu-info", "Info", false, false, cx, |this, window, cx| {
                    let media = this.store.read(cx).edit_media.clone();
                    window.close_sheet(cx);
                    dialogs::edit::open(&this.store, media, window, cx);
                }),
            )
            // Already on disk — offer to remove it instead of re-fetching it.
            .child(if is_local {
                self.item("menu-clear-download", "Clear Download", false, false, cx, {
                    let id = media.id.clone();
                    move |this, window, cx| {
                        this.store
                            .update(cx, |store, cx| store.clear_download(&id, cx));
                        window.close_sheet(cx);
                    }
                })
                .into_any_element()
            } else {
                self.item("menu-download", "Download", false, false, cx, {
                    let id = media.id.clone();
                    move |this, window, cx| {
                        this.store
                            .update(cx, |store, cx| store.add_download(&id, cx));
                        window.close_sheet(cx);
                    }
                })
                .into_any_element()
            })
            .child(self.item(
                "menu-album",
                "Go to Album",
                album.is_none(),
                false,
                cx,
                move |this, window, cx| {
                    if let Some(album) = &album {
                        let playlist = PlaylistClient::new(
                            &album.parent.id,
                            &album.parent.name,
                            media_type::ALBUM,
                        );
                        this.store
                            .update(cx, |store, cx| store.nav_add(playlist, cx));
                    }
                    window.close_sheet(cx);
                },
            ))
            .child(
                h_flex()
                    .id("menu-collections")
                    .w_full()
                    .p_4()
                    .justify_between()
                    .cursor_pointer()
                    .text_color(colors.text)
                    .hover(|style| style.bg(colors.hover))
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.collections_open = !this.collections_open;
                        cx.notify();
                    }))
                    .child("Show in Collection")
                    .child(
                        Icon::new(if self.collections_open {
                            IconName::ChevronUp
                        } else {
                            IconName::ChevronDown
                        })
                        .small(),
                    ),
            )
            .when(self.collections_open, |this| {
                this.children(media.parents.iter().enumerate().map(|(index, parent)| {
                    let store = store.clone();
                    let target = media.id.clone();
                    let parent = parent.parent.clone();
                    let label = parent.name.clone();

                    div()
                        .id(("menu-collection", index))
                        .w_full()
                        .p_4()
                        .pl_6()
                        .cursor_pointer()
                        .text_color(colors.text)
                        .hover(|style| style.bg(colors.hover))
                        .on_click(move |_, window, cx| {
                            // Open the containing collection and reveal this item within it.
                            // `offset_id` marks the item to scroll to; the list full-syncs so
                            // the target is loaded no matter how deep it sits.
                            store.update(cx, |store, cx| {
                                store.active_view = ActiveView::Media;
                                store.nav_add(
                                    PlaylistClient {
                                        id: parent.id.clone(),
                                        name: parent.name.clone(),
                                        media_type: parent.media_type,
                                        offset_id: target.clone(),
                                    },
                                    cx,
                                );
                            });
                            window.close_sheet(cx);
                        })
                        .child(label)
                }))
            })
            .when(is_admin, |this| {
                this.child(self.item(
                    "menu-delete",
                    "Delete",
                    false,
                    true,
                    cx,
                    |this, window, cx| this.delete(window, cx),
                ))
            })
            .child(
                v_flex()
                    .m_4()
                    .gap_2()
                    .flex_1()
                    .min_h_0()
                    .child(
                        div()
                            .font_weight(gpui_kit::FontWeight::SEMIBOLD)
                            .text_color(colors.text)
                            .child("Artwork"),
                    )
                    .child(
                        h_flex()
                            .id("menu-artwork")
                            .gap_2()
                            .overflow_x_scroll()
                            .children(art),
                    )
                    .child(
                        div()
                            .font_weight(gpui_kit::FontWeight::SEMIBOLD)
                            .text_color(colors.text)
                            .child("Description"),
                    )
                    .child(
                        div()
                            .id("menu-description")
                            .flex_1()
                            .min_h_0()
                            .overflow_y_scroll()
                            .text_color(colors.text)
                            .child(media.description.clone()),
                    ),
            )
            .into_any_element()
    }
}
