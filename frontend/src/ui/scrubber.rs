//! The video-scrubber style bar (`lumiere-ui/Slider.svelte`): a thin track split into
//! chapter segments at each bookmark, a played fill, a lighter hover preview, a knob that
//! only appears on hover or while scrubbing, and a tooltip with the time and chapter note.

use std::cell::Cell;
use std::rc::Rc;

use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    Bounds, Context, DispatchPhase, Entity, IntoElement, MouseButton, MouseDownEvent,
    MouseMoveEvent, MouseUpEvent, ParentElement as _, Pixels, Point, Render, Rgba, Styled as _,
    Window, canvas, deferred, div, px, relative, rgb, rgba, white,
};

use crate::store::Store;
use crate::util::format_time;
use gpui_kit::component::ActiveTheme as _;

const BAR_HEIGHT: f32 = 6.;
const HIT_HEIGHT: f32 = 16.;
const KNOB: f32 = 12.;
const GAP: f32 = 3.;

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum ScrubberKind {
    /// The playhead, segmented at bookmarks, with the time tooltip.
    Seek,
    /// A single plain bar.
    Volume,
}

pub struct Scrubber {
    store: Entity<Store>,
    kind: ScrubberKind,
    // Where the track was last laid out, for turning pointer positions into ratios.
    bounds: Rc<Cell<Bounds<Pixels>>>,
    dragging: bool,
    hovering: bool,
    hover_ratio: f32,
}

struct Segment {
    start: f64,
    end: f64,
    note: Option<String>,
}

impl Scrubber {
    pub fn new(store: Entity<Store>, kind: ScrubberKind) -> Self {
        Self {
            store,
            kind,
            bounds: Rc::new(Cell::new(Bounds::default())),
            dragging: false,
            hovering: false,
            hover_ratio: 0.,
        }
    }

    /// The ratio being scrubbed to, while the pointer is held.
    pub fn scrub_ratio(&self) -> Option<f32> {
        self.dragging.then_some(self.hover_ratio)
    }

    fn ratio_at(&self, position: Point<Pixels>) -> f32 {
        let bounds = self.bounds.get();
        let width = bounds.size.width.max(px(1.));

        ((position.x - bounds.origin.x) / width).clamp(0., 1.)
    }

    fn apply(&mut self, cx: &mut Context<Self>) {
        let ratio = self.hover_ratio;
        let kind = self.kind;

        self.store.update(cx, |store, cx| match kind {
            ScrubberKind::Seek => {
                let duration = store.player_state.duration;
                store.seek(ratio as f64 * duration, cx);
            }
            ScrubberKind::Volume => store.set_volume(ratio, cx),
        });
    }

    fn pointer_down(&mut self, position: Point<Pixels>, cx: &mut Context<Self>) {
        self.dragging = true;
        self.hover_ratio = self.ratio_at(position);
        self.apply(cx);
        cx.notify();
    }

    fn pointer_move(&mut self, position: Point<Pixels>, cx: &mut Context<Self>) {
        let hovering = self.bounds.get().contains(&position);

        if !hovering && !self.dragging {
            if self.hovering {
                self.hovering = false;
                cx.notify();
            }
            return;
        }

        self.hovering = hovering;
        self.hover_ratio = self.ratio_at(position);

        // Scrubbing follows the pointer even after it leaves the bar.
        if self.dragging {
            self.apply(cx);
        }

        cx.notify();
    }

    fn pointer_up(&mut self, cx: &mut Context<Self>) {
        if self.dragging {
            self.dragging = false;
            cx.notify();
        }
    }

    // Split the track into chapter segments at each bookmark time. Always yields at least
    // one segment spanning the whole track.
    fn segments(&self, cx: &Context<Self>) -> (Vec<Segment>, f64, f64) {
        let state = self.store.read(cx);

        if self.kind == ScrubberKind::Volume {
            let volume = state.player_state.volume as f64;
            return (
                vec![Segment {
                    start: 0.,
                    end: 1.,
                    note: None,
                }],
                1.,
                volume,
            );
        }

        let max = state.player_state.duration.max(0.);
        let value = state.player_state.current_time.clamp(0., max);

        if max <= 0. {
            return (
                vec![Segment {
                    start: 0.,
                    end: 1.,
                    note: None,
                }],
                1.,
                0.,
            );
        }

        let bookmarks = &state.current_media.bookmarks;
        let mut cuts: Vec<f64> = bookmarks
            .iter()
            .map(|b| b.time)
            .filter(|time| *time > 0. && *time < max)
            .collect();

        cuts.push(0.);
        cuts.push(max);
        cuts.sort_by(|a, b| a.total_cmp(b));
        cuts.dedup();

        let segments = cuts
            .windows(2)
            .map(|pair| Segment {
                start: pair[0],
                end: pair[1],
                note: bookmarks
                    .iter()
                    .find(|b| b.time == pair[0])
                    .map(|b| b.note.clone()),
            })
            .collect();

        (segments, max, value)
    }
}

// Fill within a single segment, clamped to its own range.
fn fill(segment: &Segment, value: f64) -> f32 {
    let span = (segment.end - segment.start).max(f64::EPSILON);
    ((value - segment.start) / span).clamp(0., 1.) as f32
}

impl Render for Scrubber {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let dark = cx.theme().is_dark();
        let active = self.hovering || self.dragging;
        let (segments, max, current) = self.segments(cx);

        // While scrubbing the bar leads; the player catches up.
        let value = match self.scrub_ratio() {
            Some(ratio) => ratio as f64 * max,
            None => current,
        };
        let value_ratio = (value / max).clamp(0., 1.) as f32;
        let hover_value = self.hover_ratio as f64 * max;

        let track: Rgba = rgb(if dark { 0x52525c } else { 0xd4d4d8 });
        let played: Rgba = rgb(if dark { 0xe4e4e7 } else { 0x3f3f46 });
        let preview: Rgba = rgba(if dark { 0x27272a66 } else { 0x9f9fa9b3 });
        let knob: Rgba = rgb(if dark { 0xf4f4f5 } else { 0x3f3f46 });
        let bar_height = if active { BAR_HEIGHT + 2. } else { BAR_HEIGHT };

        let hover_note = segments
            .iter()
            .find(|s| hover_value >= s.start && hover_value <= s.end)
            .and_then(|s| s.note.clone());

        let bars = segments.iter().map(|segment| {
            div()
                .relative()
                .h(px(bar_height))
                .w(relative(((segment.end - segment.start) / max) as f32))
                .min_w_0()
                .rounded_full()
                .overflow_hidden()
                .bg(track)
                .when(active, |this| {
                    this.child(
                        div()
                            .absolute()
                            .top_0()
                            .bottom_0()
                            .left_0()
                            .w(relative(fill(segment, hover_value)))
                            .bg(preview),
                    )
                })
                .child(
                    div()
                        .absolute()
                        .top_0()
                        .bottom_0()
                        .left_0()
                        .w(relative(fill(segment, value)))
                        .bg(played),
                )
        });

        let bounds = self.bounds.clone();
        let view = cx.entity().downgrade();

        // The whole row is the hit area; segments are the visible bars. Listening on the
        // window keeps a drag glued to this bar even when the pointer leaves it, so a
        // release anywhere reliably ends the scrub.
        let pointer = canvas(
            move |laid_out, _, _| bounds.set(laid_out),
            move |laid_out, _, window, _| {
                let down = view.clone();
                window.on_mouse_event(move |event: &MouseDownEvent, phase, _, cx| {
                    if phase == DispatchPhase::Bubble
                        && event.button == MouseButton::Left
                        && laid_out.contains(&event.position)
                    {
                        down.update(cx, |this, cx| this.pointer_down(event.position, cx))
                            .ok();
                        cx.stop_propagation();
                    }
                });

                let moved = view.clone();
                window.on_mouse_event(move |event: &MouseMoveEvent, phase, _, cx| {
                    if phase == DispatchPhase::Bubble {
                        moved
                            .update(cx, |this, cx| this.pointer_move(event.position, cx))
                            .ok();
                    }
                });

                let up = view.clone();
                window.on_mouse_event(move |_: &MouseUpEvent, phase, _, cx| {
                    if phase == DispatchPhase::Bubble {
                        up.update(cx, |this, cx| this.pointer_up(cx)).ok();
                    }
                });
            },
        )
        .absolute()
        .size_full();

        div()
            .relative()
            .w_full()
            .h(px(HIT_HEIGHT))
            .flex()
            .items_center()
            .gap(px(GAP))
            .cursor_pointer()
            .children(bars)
            .child(pointer)
            // Playhead knob, shown on hover/scrub like a video scrubber.
            .when(active, |this| {
                this.child(
                    div()
                        .absolute()
                        .top(px((HIT_HEIGHT - KNOB) / 2.))
                        .left(relative(value_ratio))
                        .ml(px(-KNOB / 2.))
                        .size(px(KNOB))
                        .rounded_full()
                        .bg(knob),
                )
            })
            .when(self.hovering && self.kind == ScrubberKind::Seek, |this| {
                this.child(deferred(
                    div()
                        .absolute()
                        .bottom(px(HIT_HEIGHT + 8.))
                        .left(relative(self.hover_ratio))
                        .ml(px(-96.))
                        .w(px(192.))
                        .px_1p5()
                        .py_1()
                        .rounded_sm()
                        .bg(rgba(0x000000cc))
                        .text_color(white())
                        .text_size(px(11.))
                        .text_center()
                        .child(format_time(hover_value))
                        .when_some(hover_note, |this, note| {
                            this.child(div().mt_0p5().line_clamp(7).child(note))
                        }),
                ))
            })
    }
}
