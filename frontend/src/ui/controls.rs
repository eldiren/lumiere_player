//! Transport controls (`AppCtrls.svelte`): seek and volume sliders, play order, the bookmark
//! and playback-speed popovers.

use gpui_kit::assets::IconName;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::input::{Textarea, TextareaState};
use gpui_kit::component::popover::Popover;
use gpui_kit::component::{Icon, Selectable as _, Sizable as _, h_flex, v_flex};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    Anchor, AppContext as _, Context, Entity, InteractiveElement as _, IntoElement,
    ParentElement as _, Render, SharedString, StatefulInteractiveElement as _, Styled as _, Window,
    div, px, rgba,
};

use super::scrubber::{Scrubber, ScrubberKind};
use super::{icon_button, media_menu, palette};
use crate::store::Store;
use crate::util::format_time;

const RATES: [f32; 7] = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75];

pub struct Controls {
    store: Entity<Store>,
    seek: Entity<Scrubber>,
    volume: Entity<Scrubber>,
    note: Entity<TextareaState>,
    edit_note: Entity<TextareaState>,
    /// The bookmark (by time) whose note is being edited.
    editing: Option<f64>,
    youtube_bookmark: bool,
}

impl Controls {
    pub fn new(store: Entity<Store>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        Self {
            seek: cx.new(|_| Scrubber::new(store.clone(), ScrubberKind::Seek)),
            volume: cx.new(|_| Scrubber::new(store.clone(), ScrubberKind::Volume)),
            note: cx.new(|cx| TextareaState::new(window, cx).placeholder("Note")),
            edit_note: cx.new(|cx| TextareaState::new(window, cx)),
            editing: None,
            youtube_bookmark: false,
            store,
        }
    }

    /// Whether the pointer is on the seek bar or scrubbing it, where its preview shows.
    pub fn seeking(&self, cx: &gpui_kit::App) -> bool {
        self.seek.read(cx).is_active()
    }

    fn bookmarks_popover(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();
        let bookmarks = self.store.read(cx).current_media.bookmarks.clone();
        let media_id = self.store.read(cx).current_media.id.clone();
        let editing = self.editing;

        Popover::new("bookmarks")
            .anchor(Anchor::BottomRight)
            .trigger(icon_button("bookmark-trigger", IconName::BookmarkPlus).tooltip("Notes"))
            .child(
                v_flex()
                    .w(px(420.))
                    .max_h(px(384.))
                    .gap_2()
                    .child(Textarea::new(&self.note).h(px(96.)))
                    .child(
                        h_flex()
                            .gap_2()
                            .items_center()
                            .child(Button::new("add-bookmark").small().label("Add").on_click(
                                cx.listener(|this, _, window, cx| {
                                    let note = this.note.read(cx).value().to_string();
                                    let youtube = this.youtube_bookmark;

                                    this.store.update(cx, |store, cx| {
                                        let id = store.current_media.id.clone();
                                        let time = store.player_state.current_time;

                                        if !id.is_empty() {
                                            store.add_bookmark(&id, &note, time, youtube, cx);
                                        }
                                    });

                                    this.note
                                        .update(cx, |input, cx| input.set_value("", window, cx));
                                }),
                            ))
                            .child(
                                // Treat the note as a YouTube video id to import chapters from.
                                icon_button("youtube-bookmark", IconName::SquarePlay)
                                    .selected(self.youtube_bookmark)
                                    .tooltip("Import from a YouTube video id")
                                    .on_click(cx.listener(|this, _, _, cx| {
                                        this.youtube_bookmark = !this.youtube_bookmark;
                                        cx.notify();
                                    })),
                            ),
                    )
                    .child(
                        v_flex()
                            .id("bookmark-list")
                            .flex_1()
                            .min_h_0()
                            .overflow_y_scroll()
                            .children(bookmarks.into_iter().enumerate().map(
                                |(index, bookmark)| {
                                    let time = bookmark.time;
                                    let stamp = format_time(time);

                                    if editing == Some(time) {
                                        return h_flex()
                                            .w_full()
                                            .gap_2()
                                            .p_2()
                                            .child(div().text_color(colors.text).child(stamp))
                                            .child(
                                                div().flex_1().child(
                                                    Textarea::new(&self.edit_note).h(px(96.)),
                                                ),
                                            )
                                            .child(
                                                icon_button(("save-note", index), IconName::Check)
                                                    .on_click(cx.listener({
                                                        let media_id = media_id.clone();
                                                        move |this, _, _, cx| {
                                                            let note = this
                                                                .edit_note
                                                                .read(cx)
                                                                .value()
                                                                .to_string();
                                                            this.store.update(cx, |store, cx| {
                                                                store.update_bookmark(
                                                                    &media_id, time, &note, cx,
                                                                )
                                                            });
                                                            this.editing = None;
                                                            cx.notify();
                                                        }
                                                    })),
                                            )
                                            .child(
                                                icon_button(("cancel-note", index), IconName::X)
                                                    .on_click(cx.listener(|this, _, _, cx| {
                                                        this.editing = None;
                                                        cx.notify();
                                                    })),
                                            )
                                            .into_any_element();
                                    }

                                    h_flex()
                                        .w_full()
                                        .gap_2()
                                        .p_2()
                                        .hover(|style| style.bg(colors.hover))
                                        .child(
                                            v_flex()
                                                .id(("bookmark", index))
                                                .flex_1()
                                                .min_w_0()
                                                .cursor_pointer()
                                                .on_click({
                                                    let store = store.clone();
                                                    move |_, _, cx| {
                                                        store.update(cx, |store, cx| {
                                                            store.seek(time, cx)
                                                        })
                                                    }
                                                })
                                                .child(div().text_color(colors.text).child(stamp))
                                                .child(
                                                    div()
                                                        .text_sm()
                                                        .text_color(colors.text_muted)
                                                        .child(bookmark.note.clone()),
                                                ),
                                        )
                                        .child(
                                            icon_button(("edit-note", index), IconName::Pencil)
                                                .on_click(cx.listener({
                                                    let note = bookmark.note.clone();
                                                    move |this, _, window, cx| {
                                                        this.editing = Some(time);
                                                        this.edit_note.update(cx, |input, cx| {
                                                            input.set_value(
                                                                note.clone(),
                                                                window,
                                                                cx,
                                                            )
                                                        });
                                                        cx.notify();
                                                    }
                                                })),
                                        )
                                        .child(
                                            icon_button(("delete-note", index), IconName::Trash)
                                                .on_click({
                                                    let store = store.clone();
                                                    let media_id = media_id.clone();
                                                    move |_, _, cx| {
                                                        store.update(cx, |store, cx| {
                                                            store.remove_bookmark(
                                                                &media_id, time, cx,
                                                            )
                                                        })
                                                    }
                                                }),
                                        )
                                        .into_any_element()
                                },
                            )),
                    ),
            )
    }

    fn rate_popover(&self, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();
        let current = self.store.read(cx).player_state.rate;

        Popover::new("rate")
            .anchor(Anchor::BottomRight)
            .trigger(icon_button("rate-trigger", IconName::Gauge).tooltip("Playback speed"))
            .child(
                v_flex().children(RATES.iter().enumerate().map(|(index, rate)| {
                    let rate = *rate;
                    let store = store.clone();

                    div()
                        .id(("rate", index))
                        .px_4()
                        .py_2()
                        .cursor_pointer()
                        .text_color(if (rate - current).abs() < 0.001 {
                            colors.accent
                        } else {
                            colors.text
                        })
                        .hover(|style| style.bg(colors.hover))
                        .on_click(move |_, _, cx| {
                            store.update(cx, |store, cx| store.set_rate(rate, cx))
                        })
                        .child(rate.to_string())
                })),
            )
    }
}

impl Render for Controls {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();
        let fullscreen = window.is_fullscreen();

        let state = self.store.read(cx);
        let player = &state.player_state;
        let media = state.current_media.clone();
        let duration = player.duration;
        let playing = player.playing;
        let muted = player.muted;
        let shuffle = state.shuffle;
        let repeat = state.repeat;

        // While scrubbing, the readout previews where the playhead is being dragged to.
        let shown_time = match self.seek.read(cx).scrub_ratio() {
            Some(ratio) => ratio as f64 * duration,
            None => player.current_time,
        };

        let artist = media.meta_str("artist");
        let album = media.meta_str("album");

        let act = |action: fn(&mut Store, &mut Context<Store>)| {
            let store = store.clone();
            move |_: &gpui_kit::ClickEvent, _: &mut Window, cx: &mut gpui_kit::App| {
                store.update(cx, |store, cx| action(store, cx))
            }
        };

        let toggled = |on: bool| if on { colors.accent } else { colors.text };

        v_flex()
            .w_full()
            .flex_none()
            .p_2p5()
            .gap_1()
            .text_color(colors.text)
            .map(|this| {
                if fullscreen {
                    this.bg(rgba(0x151515cc))
                } else {
                    this.bg(colors.chrome)
                }
            })
            .child(
                h_flex()
                    .gap_2()
                    .items_center()
                    .child(
                        icon_button(
                            "mute",
                            if muted {
                                IconName::VolumeX
                            } else {
                                IconName::Volume2
                            },
                        )
                        .on_click(act(Store::toggle_mute)),
                    )
                    .child(div().w(px(80.)).flex_none().child(self.volume.clone()))
                    .child(div().flex_1().min_w_0().child(self.seek.clone())),
            )
            .child(
                h_flex()
                    .gap_3()
                    .items_center()
                    .child(
                        h_flex()
                            .gap_1()
                            .child(
                                Button::new("shuffle")
                                    .ghost()
                                    .small()
                                    .icon(Icon::new(IconName::Shuffle).text_color(toggled(shuffle)))
                                    .on_click(act(Store::toggle_shuffle)),
                            )
                            .child(
                                icon_button("previous", IconName::SkipBack)
                                    .on_click(act(Store::prev_media)),
                            )
                            .child(
                                icon_button(
                                    "play",
                                    if playing {
                                        IconName::Pause
                                    } else {
                                        IconName::CirclePlay
                                    },
                                )
                                .on_click(act(Store::toggle_play)),
                            )
                            .child(icon_button("next", IconName::SkipForward).on_click({
                                let store = store.clone();
                                move |_, _, cx| {
                                    store.update(cx, |store, cx| {
                                        store.next_media(cx);
                                    })
                                }
                            }))
                            .child(
                                Button::new("repeat")
                                    .ghost()
                                    .small()
                                    .icon(
                                        Icon::new(if repeat == 2 {
                                            IconName::Repeat1
                                        } else {
                                            IconName::Repeat
                                        })
                                        .text_color(toggled(repeat != 0)),
                                    )
                                    .on_click(act(Store::cycle_repeat)),
                            ),
                    )
                    .child(div().flex_none().text_xs().child(format!(
                        "{} / {}",
                        format_time(shown_time),
                        format_time(duration)
                    )))
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .truncate()
                            .text_xs()
                            .child(media.name.clone()),
                    )
                    .child(icon_button("current-menu", IconName::Menu).on_click({
                        let store = store.clone();
                        let media = media.clone();
                        move |_, window, cx| {
                            if !media.id.is_empty() {
                                media_menu::open(&store, vec![media.clone()], window, cx);
                            }
                        }
                    })),
            )
            .child(
                h_flex()
                    .gap_2()
                    .items_center()
                    .child(
                        h_flex()
                            .flex_1()
                            .min_w_0()
                            .gap_2()
                            .text_sm()
                            .child(div().truncate().child(SharedString::from(artist.clone())))
                            .when(!artist.is_empty() && !album.is_empty(), |this| {
                                this.child("•")
                            })
                            .child(div().truncate().child(SharedString::from(album.clone()))),
                    )
                    .child(self.bookmarks_popover(cx))
                    .child(self.rate_popover(cx))
                    .child(
                        icon_button("fullscreen", IconName::Fullscreen)
                            .on_click(|_, window, _| window.toggle_fullscreen()),
                    ),
            )
    }
}
