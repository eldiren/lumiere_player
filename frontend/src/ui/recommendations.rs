//! Recommended albums, artists and songs (`AppRecommendations.svelte`).

use gpui_kit::assets::IconName;
use gpui_kit::component::spinner::Spinner;
use gpui_kit::component::{h_flex, v_flex};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    App, Context, Entity, InteractiveElement as _, IntoElement, ParentElement as _, Render,
    SharedString, StatefulInteractiveElement as _, Styled as _, Window, div, px, rgba, white,
};

use super::{artwork, icon_button, palette};
use crate::assets;
use crate::model::{PlaylistClient, RecommendationItem, media_type};
use crate::store::{ActiveView, Store};

pub struct RecommendationsView {
    store: Entity<Store>,
}

impl RecommendationsView {
    pub fn new(store: Entity<Store>) -> Self {
        Self { store }
    }

    fn row(
        &self,
        title: &'static str,
        items: &[RecommendationItem],
        fallback: &'static str,
        window: &Window,
        cx: &mut App,
    ) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();

        v_flex()
            .gap_2()
            .child(
                div()
                    .px_4()
                    .pt_2()
                    .text_lg()
                    .font_weight(gpui_kit::FontWeight::BOLD)
                    .text_color(colors.text)
                    .child(title),
            )
            .when(items.is_empty(), |this| {
                this.child(
                    div()
                        .px_4()
                        .pb_2()
                        .text_sm()
                        .text_color(colors.text_muted)
                        .child("No recommendations"),
                )
            })
            .when(!items.is_empty(), |this| {
                this.child(
                    h_flex()
                        .id(SharedString::from(format!("recommendations-{title}")))
                        .gap_4()
                        .px_4()
                        .pb_2()
                        .items_start()
                        .overflow_x_scroll()
                        .children(items.iter().map(|item| {
                            let media = item.media.clone();
                            let in_library = item.in_library;
                            let artist = media.meta_str("artist");
                            let art = artwork(
                                &store,
                                media.artwork.first(),
                                fallback,
                                144.,
                                window,
                                cx,
                            );

                            let select = {
                                let store = store.clone();
                                let media = media.clone();

                                move |_: &gpui_kit::ClickEvent, _: &mut Window, cx: &mut App| {
                                    // External (non-library) suggestions are display-only.
                                    if !in_library {
                                        return;
                                    }

                                    store.update(cx, |store, cx| match media.media_type {
                                        media_type::AUDIO_TRACK | media_type::VIDEO_TRACK => {
                                            store.get_media(&media.id, true, false, cx)
                                        }
                                        media_type::ALBUM
                                        | media_type::PLAYLIST
                                        | media_type::COLLECTION => {
                                            store.nav_add(
                                                PlaylistClient::new(
                                                    &media.id,
                                                    &media.name,
                                                    media.media_type,
                                                ),
                                                cx,
                                            );
                                            store.active_view = ActiveView::Media;
                                        }
                                        _ => {}
                                    });
                                }
                            };

                            v_flex()
                                .id(SharedString::from(format!("{title}-{}", media.id)))
                                .w(px(152.))
                                .flex_none()
                                .gap_1()
                                .p_1()
                                .rounded_sm()
                                .when(in_library, |this| this.cursor_pointer())
                                .hover(|style| style.bg(colors.hover))
                                .on_click(select)
                                .child(
                                    div()
                                        .relative()
                                        .size(px(144.))
                                        .rounded_sm()
                                        .overflow_hidden()
                                        .child(art)
                                        .when(!in_library && title != "Artists", |this| {
                                            this.child(
                                                div()
                                                    .absolute()
                                                    .bottom_1()
                                                    .right_1()
                                                    .px_1p5()
                                                    .rounded_sm()
                                                    .bg(rgba(0x000000b3))
                                                    .text_color(white())
                                                    .text_size(px(10.))
                                                    .child("NOT IN LIBRARY"),
                                            )
                                        }),
                                )
                                .child(
                                    div()
                                        .w_full()
                                        .text_sm()
                                        .line_clamp(2)
                                        .text_color(colors.text)
                                        .child(media.name.clone()),
                                )
                                .when(!artist.is_empty(), |this| {
                                    this.child(
                                        div()
                                            .w_full()
                                            .text_xs()
                                            .truncate()
                                            .text_color(colors.text_muted)
                                            .child(artist),
                                    )
                                })
                        })),
                )
            })
    }
}

impl Render for RecommendationsView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();

        let (recommendations, fetching) = {
            let state = self.store.read(cx);
            (state.recommendations.clone(), state.recommendations_fetching)
        };

        v_flex()
            .size_full()
            .child(
                h_flex()
                    .flex_none()
                    .p_2()
                    .gap_2()
                    .items_center()
                    .bg(colors.subheader)
                    .child(div().text_color(colors.text).child("Recommendations"))
                    .child(icon_button("refresh-recommendations", IconName::RefreshCw).on_click(
                        move |_, _, cx| {
                            store.update(cx, |store, cx| store.fetch_recommendations(cx))
                        },
                    ))
                    .when(fetching, |this| this.child(Spinner::new())),
            )
            .child(
                v_flex()
                    .id("recommendations")
                    .flex_1()
                    .min_h_0()
                    .gap_4()
                    .py_2()
                    .overflow_y_scroll()
                    .child(self.row(
                        "Albums",
                        &recommendations.albums,
                        assets::UNKNOWN_COLLECTION,
                        window,
                        cx,
                    ))
                    .child(self.row(
                        "Artists",
                        &recommendations.artists,
                        assets::UNKNOWN_MUSIC,
                        window,
                        cx,
                    ))
                    .child(self.row(
                        "Songs",
                        &recommendations.songs,
                        assets::UNKNOWN_MUSIC,
                        window,
                        cx,
                    )),
            )
    }
}
