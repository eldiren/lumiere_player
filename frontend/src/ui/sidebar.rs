//! The left-hand library and playlist list (`AppPlaylist.svelte`).

use gpui_kit::assets::IconName;
use gpui_kit::component::spinner::Spinner;
use gpui_kit::component::{Sizable as _, h_flex, v_flex};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    Context, Entity, ExternalPaths, InteractiveElement as _, IntoElement, ParentElement as _,
    Render, SharedString, StatefulInteractiveElement as _, Styled as _, Window, div, rgba,
};

use super::{dialogs, icon_button, palette};
use crate::model::{ID_ALBUMS, ID_LIBRARY, ID_QUICK_PLAY, ID_TRASH, PlaylistClient, media_type};
use crate::store::Store;

pub struct Sidebar {
    store: Entity<Store>,
}

impl Sidebar {
    pub fn new(store: Entity<Store>) -> Self {
        Self { store }
    }

    fn entry(
        &self,
        id: &'static str,
        label: &'static str,
        cx: &mut Context<Self>,
        action: impl Fn(&mut Store, &mut Context<Store>) + 'static,
    ) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();

        div()
            .id(id)
            .w_full()
            .p_2()
            .border_b_2()
            .border_color(colors.separator)
            .text_color(colors.text)
            .cursor_pointer()
            .hover(|style| style.bg(colors.hover))
            .on_click(move |_, _, cx| store.update(cx, |store, cx| action(store, cx)))
            .child(label)
    }
}

fn builtin(id: &'static str, name: &'static str) -> impl Fn(&mut Store, &mut Context<Store>) {
    move |store, cx| store.go_to_playlist(PlaylistClient::new(id, name, media_type::PLAYLIST), cx)
}

impl Render for Sidebar {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();

        let (is_admin, fetching, playlists) = {
            let state = self.store.read(cx);

            let playlists: Vec<_> = state
                .playlists
                .iter()
                .filter_map(|id| state.db.get(id))
                .map(|p| (p.id.clone(), p.name.clone(), p.media_type, p.smart))
                .collect();

            (state.user.is_admin, state.playlists_fetching, playlists)
        };

        let heading = |text: &'static str| {
            div()
                .py_2p5()
                .pl_5()
                .text_xl()
                .font_weight(gpui_kit::FontWeight::BOLD)
                .text_color(colors.text)
                .child(text)
        };

        v_flex()
            .id("sidebar")
            .size_full()
            .overflow_y_scroll()
            .child(
                // Media files dropped here are uploaded to the library.
                v_flex()
                    .id("library")
                    .bg(colors.sidebar)
                    .drag_over::<ExternalPaths>(|style, _, _, _| style.bg(rgba(0x96000033)))
                    .on_drop(cx.listener(|this, paths: &ExternalPaths, _, cx| {
                        let files = paths.paths().to_vec();
                        this.store
                            .update(cx, |store, cx| store.upload_media_files(files, cx));
                    }))
                    .child(heading("Library"))
                    .child(self.entry("nav-library", "Library", cx, builtin(ID_LIBRARY, "Library")))
                    .child(self.entry("nav-albums", "Albums", cx, builtin(ID_ALBUMS, "Albums")))
                    .child(self.entry(
                        "nav-quick-play",
                        "Quick Play",
                        cx,
                        builtin(ID_QUICK_PLAY, "Quick Play"),
                    ))
                    .child(
                        self.entry("nav-recommendations", "Recommendations", cx, |store, cx| {
                            store.show_recommendations(cx)
                        }),
                    )
                    .when(is_admin, |this| {
                        this.child(self.entry(
                            "nav-trash",
                            "Recently Deleted",
                            cx,
                            builtin(ID_TRASH, "Recently Deleted"),
                        ))
                    }),
            )
            .child(
                h_flex()
                    .mt_4()
                    .items_center()
                    .child(heading("Playlists"))
                    .when(fetching, |this| {
                        this.child(div().px_2().child(Spinner::new()))
                    })
                    .child(
                        icon_button("refresh-playlists", IconName::RefreshCw).on_click({
                            let store = store.clone();
                            move |_, _, cx| store.update(cx, |store, cx| store.get_playlists(cx))
                        }),
                    ),
            )
            .when(playlists.is_empty(), |this| {
                this.child(div().p_2().text_color(colors.text).child("No Playlists"))
            })
            .children(playlists.into_iter().map(|(id, name, kind, smart)| {
                let open = {
                    let store = store.clone();
                    let id = id.clone();
                    let name = name.clone();

                    move |_: &gpui_kit::ClickEvent, _: &mut Window, cx: &mut gpui_kit::App| {
                        store.update(cx, |store, cx| {
                            store.go_to_playlist(PlaylistClient::new(&id, &name, kind), cx)
                        })
                    }
                };

                h_flex()
                    .w_full()
                    .items_center()
                    .border_b_2()
                    .border_color(colors.separator)
                    .child(
                        div()
                            .id(SharedString::from(format!("playlist-{id}")))
                            .flex_1()
                            .min_w_0()
                            .p_2()
                            .truncate()
                            .text_color(colors.text)
                            .cursor_pointer()
                            .hover(|style| style.bg(colors.hover))
                            .on_click(open)
                            .child(name),
                    )
                    .when(smart, |this| {
                        let store = store.clone();
                        let id = id.clone();

                        this.child(
                            icon_button(
                                SharedString::from(format!("rules-{id}")),
                                IconName::Settings,
                            )
                            .xsmall()
                            .tooltip("Edit smart rules")
                            .on_click(move |_, window, cx| {
                                dialogs::smart::open_for_playlist(&store, &id, window, cx)
                            }),
                        )
                    })
            }))
    }
}
