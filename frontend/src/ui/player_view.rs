//! The video surface (`AppPlayer.svelte`). Audio needs no view at all; for video the decoded
//! frames are painted straight from AVFoundation's pixel buffers (macOS) or as images from
//! the ffmpeg backend (Linux, Windows, and on macOS what AVFoundation cannot decode).

use std::sync::Arc;
use std::time::{Duration, Instant};

use gpui_kit::component::menu::{ContextMenuExt as _, PopupMenuItem};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    App, AppContext as _, Context, Entity, InteractiveElement as _, IntoElement,
    ParentElement as _, Render, RenderImage, StatefulInteractiveElement as _, Styled as _, Window,
    black, div, px, rgba, white,
};

use super::controls::Controls;
use crate::model::media_type;
use crate::player::VideoFrame;
use crate::store::{Store, ToastKind};

// In fullscreen the controls hide themselves once the pointer has been still this long.
const CONTROLS_LINGER: Duration = Duration::from_secs(5);

// Right-click > Screenshot: grab the frame on screen and save it as a PNG.
fn save_screenshot(store: &Entity<Store>, cx: &mut App) {
    let (snapshot, name) = store.update(cx, |store, _| {
        (store.video_snapshot(), store.current_media.name.clone())
    });

    let Some(snapshot) = snapshot else {
        store.update(cx, |store, cx| {
            store.toast(ToastKind::Error, "There is no video frame to capture", cx)
        });
        return;
    };

    let directory = dirs::picture_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_default();
    let suggested = format!("{}.png", crate::ytdlp::safe_path_segment(&name));
    let target = cx.prompt_for_new_path(&directory, Some(&suggested));
    let store = store.clone();

    cx.spawn(async move |cx| {
        let Ok(Ok(Some(path))) = target.await else {
            return;
        };

        let path = if path.extension().is_none() {
            path.with_extension("png")
        } else {
            path
        };

        let saved = cx
            .background_spawn(async move {
                snapshot
                    .save_with_format(&path, image::ImageFormat::Png)
                    .is_ok()
            })
            .await;

        cx.update(|cx| {
            store.update(cx, |store, cx| {
                if saved {
                    store.toast(ToastKind::Success, "Screenshot saved", cx);
                } else {
                    store.toast(ToastKind::Error, "Could not save the screenshot", cx);
                }
            })
        });
    })
    .detach();
}

pub struct PlayerView {
    store: Entity<Store>,
    controls: Entity<Controls>,
    last_pointer_move: Option<Instant>,
    // The image last painted, so its texture can be released when the next one replaces it.
    painted: Option<Arc<RenderImage>>,
}

impl PlayerView {
    pub fn new(store: Entity<Store>, controls: Entity<Controls>) -> Self {
        Self {
            store,
            controls,
            last_pointer_move: None,
            painted: None,
        }
    }

    fn video(
        &mut self,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Option<gpui_kit::AnyElement> {
        use gpui_kit::{ObjectFit, StyledImage as _, img};

        let frame = self.store.update(cx, |store, _| store.video_frame());
        let image = match &frame {
            Some(VideoFrame::Image(image)) => Some(image.clone()),
            _ => None,
        };

        // Every image frame is its own image as far as GPUI's atlas is concerned; let go of
        // the one this replaces or its texture would stay behind.
        if let Some(painted) = self.painted.take()
            && image
                .as_ref()
                .is_none_or(|image| !Arc::ptr_eq(image, &painted))
        {
            let _ = window.drop_image(painted);
        }

        self.painted = image;

        let element = match frame? {
            #[cfg(target_os = "macos")]
            VideoFrame::Surface(buffer) => gpui_kit::surface(buffer)
                .object_fit(ObjectFit::Contain)
                .size_full()
                .into_any_element(),
            VideoFrame::Image(image) => img(image)
                .object_fit(ObjectFit::Contain)
                .size_full()
                .into_any_element(),
        };

        Some(element)
    }
}

impl Render for PlayerView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let fullscreen = window.is_fullscreen();

        let (is_video, playing, subtitle) = {
            let state = self.store.read(cx);
            let time = state.player_state.current_time;

            (
                state.current_media.media_type == media_type::VIDEO_TRACK,
                state.player_state.playing,
                state.subtitle_at(time).map(|cue| cue.text.clone()),
            )
        };

        // Audio: nothing to show outside fullscreen.
        if !is_video && !fullscreen {
            return div().into_any_element();
        }

        // New frames arrive at the display's pace, not the store's.
        if is_video && playing {
            window.request_animation_frame();
        }

        // Resting on the seek bar to read its preview counts as using the controls.
        if fullscreen && self.controls.read(cx).seeking(cx) {
            self.last_pointer_move = Some(Instant::now());
        }

        let show_controls = fullscreen
            && self
                .last_pointer_move
                .is_some_and(|at| at.elapsed() < CONTROLS_LINGER);

        // Come back to hide the controls even if nothing else redraws in the meantime.
        if show_controls && !playing {
            window.request_animation_frame();
        }

        let store = self.store.clone();
        let video = self.video(window, cx);

        div()
            .id("video")
            .relative()
            .bg(black())
            .overflow_hidden()
            .map(|this| {
                if fullscreen {
                    this.size_full()
                } else {
                    this.w_full().max_w(px(420.)).h(px(240.)).flex_none()
                }
            })
            .on_mouse_move(cx.listener(|this, _, _, cx| {
                this.last_pointer_move = Some(Instant::now());
                cx.notify();
            }))
            // A click toggles playback; a double click goes in or out of fullscreen. Its
            // first click has already toggled playback, so the second puts it back.
            .on_click(move |event, window, cx| {
                if !event.standard_click() {
                    return;
                }

                store.update(cx, |store, cx| store.toggle_play(cx));

                if event.click_count() == 2 {
                    window.toggle_fullscreen();
                }
            })
            .children(video)
            .when_some(subtitle, |this, text| {
                this.child(
                    div()
                        .absolute()
                        .left_0()
                        .right_0()
                        .bottom(px(if show_controls { 132. } else { 16. }))
                        .flex()
                        .justify_center()
                        .child(
                            div()
                                .px_2()
                                .py_1()
                                .rounded_sm()
                                .bg(rgba(0x000000b3))
                                .text_color(white())
                                .text_center()
                                .child(text),
                        ),
                )
            })
            .when(show_controls, |this| {
                this.child(
                    div()
                        .id("fullscreen-controls")
                        .absolute()
                        .left_0()
                        .right_0()
                        .bottom_0()
                        // Clicks on the controls must not toggle playback underneath.
                        .on_click(|_, _, cx| cx.stop_propagation())
                        .child(self.controls.clone()),
                )
            })
            .context_menu({
                let store = self.store.clone();

                move |menu, _, _| {
                    let store = store.clone();

                    menu.item(
                        PopupMenuItem::new("Screenshot")
                            .on_click(move |_, _, cx| save_screenshot(&store, cx)),
                    )
                }
            })
            .into_any_element()
    }
}
