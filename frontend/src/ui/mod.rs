//! Views. Each file is the counterpart of a Svelte component in `frontend/src/components`.

pub mod controls;
pub mod dialogs;
pub mod login;
pub mod media_list;
pub mod media_menu;
pub mod nav;
pub mod player_view;
pub mod recommendations;
pub mod scrubber;
pub mod shell;
pub mod sidebar;
pub mod tags;

use gpui_kit::assets::IconName;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::{ActiveTheme as _, Icon, Sizable as _, h_flex, v_flex};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    AnyElement, App, Entity, InteractiveElement as _, IntoElement, ObjectFit, ParentElement as _,
    Rgba, SharedString, StatefulInteractiveElement as _, Styled as _, StyledImage as _, Window,
    div, img, px, rgb,
};

use crate::assets;
use crate::model::{Media, PlaylistClient, media_type};
use crate::store::Store;

/// The zinc palette the web client's Tailwind classes resolved to, by colour scheme.
#[derive(Clone, Copy)]
pub struct Palette {
    /// Window background (`bg-zinc-300 dark:bg-zinc-800`).
    pub background: Rgba,
    /// Header bar and transport background (`bg-zinc-500`).
    pub chrome: Rgba,
    /// List subheader (`bg-zinc-100 dark:bg-black`).
    pub subheader: Rgba,
    /// Sidebar library block.
    pub sidebar: Rgba,
    pub text: Rgba,
    pub text_muted: Rgba,
    pub hover: Rgba,
    pub separator: Rgba,
    pub button: Rgba,
    pub accent: Rgba,
    pub danger: Rgba,
    pub success: Rgba,
    pub overlay: Rgba,
}

pub fn palette(cx: &App) -> Palette {
    let dark = cx.theme().is_dark();

    Palette {
        background: rgb(if dark { 0x27272a } else { 0xd4d4d8 }),
        chrome: rgb(0x71717b),
        subheader: rgb(if dark { 0x000000 } else { 0xf4f4f5 }),
        sidebar: rgb(if dark { 0x212125 } else { 0xa1a1aa }),
        text: rgb(if dark { 0xe4e4e7 } else { 0x27272a }),
        text_muted: rgb(0x9f9fa9),
        hover: rgb(if dark { 0x52525c } else { 0xe4e4e7 }),
        separator: rgb(0x52525c),
        button: rgb(0x9f9fa9),
        accent: rgb(0xff6900),
        danger: rgb(0xe7000b),
        success: rgb(0x00a63e),
        overlay: rgb(0x18181b),
    }
}

/// A round, borderless icon button — the `h-8 w-8 rounded-full` buttons of the web UI.
pub fn icon_button(id: impl Into<gpui_kit::ElementId>, icon: IconName) -> Button {
    Button::new(id).ghost().small().icon(Icon::new(icon))
}

/// A labelled text field with an optional validation message under it.
pub fn field(
    label: impl Into<SharedString>,
    state: &Entity<InputState>,
    error: Option<&String>,
    cx: &App,
) -> impl IntoElement {
    let colors = palette(cx);

    v_flex()
        .gap_1()
        .child(div().text_sm().text_color(colors.text).child(label.into()))
        .child(Input::new(state))
        .when_some(error.cloned(), |this, error| {
            this.child(div().text_xs().text_color(colors.danger).child(error))
        })
}

pub fn fallback_art(media_type: i32) -> &'static str {
    match media_type {
        media_type::AUDIO_TRACK => assets::UNKNOWN_MUSIC,
        media_type::VIDEO_TRACK => assets::UNKNOWN_VIDEO,
        _ => assets::UNKNOWN_COLLECTION,
    }
}

/// Artwork at `points` square: the cached thumbnail when it is ready, the bundled
/// placeholder otherwise.
pub fn artwork(
    store: &Entity<Store>,
    url: Option<&String>,
    fallback: &'static str,
    points: f32,
    window: &Window,
    cx: &mut App,
) -> AnyElement {
    let device_pixels = (points * window.scale_factor()).ceil() as u32;

    let image =
        url.and_then(|url| store.update(cx, |store, cx| store.artwork(url, device_pixels, cx)));

    let element = match image {
        Some(image) => img(image),
        None => img(fallback),
    };

    // `img` adopts the picture's own aspect ratio unless one is set, and Taffy then grows a
    // leaf's height to `width / ratio` even when both sides are fixed, so a portrait cover
    // would spill out of its square. Pin the box square and let `Contain` letterbox inside.
    element
        .size(px(points))
        .aspect_square()
        .object_fit(ObjectFit::Contain)
        .into_any_element()
}

pub fn media_icon(media_type: i32) -> IconName {
    match media_type {
        media_type::AUDIO_TRACK => IconName::Music,
        media_type::VIDEO_TRACK | media_type::YOUTUBE => IconName::Film,
        media_type::ALBUM => IconName::DiscAlbum,
        _ => IconName::Images,
    }
}

pub struct RowOptions {
    pub show_select: bool,
    pub selected: bool,
    /// Album views show the track number beside the title.
    pub track_number: bool,
    pub highlighted: bool,
}

/// One media row (`AppMediaListItem.svelte`): artwork, title, artist and the per-row
/// actions. While the list is in selection mode a click goes to `on_select` instead of
/// opening or playing the row, and a selected row is shown highlighted.
pub fn media_row(
    store: &Entity<Store>,
    media: &Media,
    options: RowOptions,
    on_select: Option<Box<dyn Fn(&gpui_kit::ClickEvent, &mut Window, &mut App) + 'static>>,
    window: &Window,
    cx: &mut App,
) -> gpui_kit::Stateful<gpui_kit::Div> {
    let colors = palette(cx);
    let id = media.id.clone();
    let (is_local, in_quick_play) = {
        let store = store.read(cx);
        (store.is_local(&media.id), store.in_quick_play(&media.id))
    };

    let selected = options.show_select && options.selected;
    let selected_bg = {
        let mut accent = colors.accent;
        accent.a = 0.35;
        accent
    };

    let art = artwork(
        store,
        media.artwork.first(),
        fallback_art(media.media_type),
        56.,
        window,
        cx,
    );

    let artist = media.meta_str("artist");
    let track_number = options
        .track_number
        .then(|| media.meta_i64("mediaNumber"))
        .flatten();

    let open = {
        let store = store.clone();
        let media = media.clone();

        move |_: &gpui_kit::ClickEvent, _: &mut Window, cx: &mut App| {
            store.update(cx, |store, cx| match media.media_type {
                media_type::AUDIO_TRACK | media_type::VIDEO_TRACK => {
                    store.get_media(&media.id, true, false, cx)
                }
                media_type::PLAYLIST | media_type::ALBUM | media_type::COLLECTION => store.nav_add(
                    PlaylistClient::new(&media.id, &media.name, media.media_type),
                    cx,
                ),
                _ => {}
            });
        }
    };

    let quick_play = {
        let store = store.clone();
        let id = id.clone();

        if in_quick_play {
            icon_button(SharedString::from(format!("unqueue-{id}")), IconName::ListX)
                .tooltip("Remove from quick play")
                .on_click(move |_, _, cx| {
                    cx.stop_propagation();
                    store.update(cx, |store, cx| {
                        store.delete_collection(vec![id.clone()], crate::model::ID_QUICK_PLAY, cx)
                    });
                })
        } else {
            icon_button(
                SharedString::from(format!("queue-{id}")),
                IconName::ListPlus,
            )
            .tooltip("Add To Quick Play")
            .on_click(move |_, _, cx| {
                cx.stop_propagation();
                store.update(cx, |store, cx| store.add_quick_play(vec![id.clone()], cx));
            })
        }
    };

    let menu = {
        let store = store.clone();
        let media = media.clone();

        icon_button(SharedString::from(format!("menu-{id}")), IconName::Menu).on_click(
            move |_, window, cx| {
                cx.stop_propagation();
                media_menu::open(&store, vec![media.clone()], window, cx);
            },
        )
    };

    h_flex()
        .id(SharedString::from(format!("row-{id}")))
        .w_full()
        .px_1()
        .py_2()
        .gap_2()
        .border_b_2()
        .border_color(colors.separator)
        .when(options.highlighted, |this| {
            this.bg(gpui_kit::rgba(0x60a5fa73))
        })
        .map(|this| {
            if selected {
                this.bg(selected_bg)
            } else {
                this.hover(|style| style.bg(colors.hover))
            }
        })
        .cursor_pointer()
        .map(|this| match on_select.filter(|_| options.show_select) {
            Some(on_select) => this.on_click(on_select),
            None => this.on_click(open),
        })
        .child(
            h_flex()
                .size(px(56.))
                .flex_none()
                .justify_center()
                .child(art),
        )
        .child(
            v_flex()
                .flex_1()
                .min_w_0()
                .child(
                    h_flex()
                        .gap_2()
                        .child(
                            Icon::new(media_icon(media.media_type))
                                .small()
                                .text_color(colors.text),
                        )
                        .when_some(track_number, |this, number| {
                            this.child(
                                div()
                                    .text_sm()
                                    .text_color(colors.text_muted)
                                    .child(number.to_string()),
                            )
                        })
                        .child(
                            div()
                                .flex_1()
                                .min_w_0()
                                .truncate()
                                .text_color(colors.text)
                                .child(media.name.clone()),
                        ),
                )
                .child(
                    div()
                        .text_xs()
                        .truncate()
                        .text_color(colors.text_muted)
                        .child(artist),
                ),
        )
        .child(
            h_flex()
                .flex_none()
                .gap_1()
                .when(is_local, |this| {
                    this.child(
                        Icon::new(IconName::HardDrive)
                            .small()
                            .text_color(colors.text),
                    )
                })
                .child(quick_play)
                .child(menu),
        )
}
