//! The chip-style tags field (`lumiere-ui/Tags.svelte`): tags sit inline before the text
//! cursor, Enter (or leaving the field) adds one, Backspace on an empty field takes the last
//! one back, pasted text is split on commas, and an optional suggestion list completes from
//! a fixed vocabulary.

use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::component::{ActiveTheme as _, h_flex, v_flex};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    App, AppContext as _, Context, Entity, InteractiveElement as _, IntoElement, KeyDownEvent,
    ParentElement as _, Render, SharedString, StatefulInteractiveElement as _, Styled as _,
    Subscription, Window, div, px, rgb, white,
};

use super::palette;

#[derive(Clone, Default)]
pub struct TagsOptions {
    pub placeholder: String,
    /// 0 means unlimited.
    pub max_tags: usize,
    pub only_unique: bool,
    /// Suggestions offered while typing.
    pub autocomplete: Vec<String>,
    /// Only values from `autocomplete` may be added.
    pub only_autocomplete: bool,
    /// Characters typed before suggestions appear.
    pub min_chars: usize,
}

pub struct TagsInput {
    tags: Vec<String>,
    input: Entity<InputState>,
    options: TagsOptions,
    matches: Vec<String>,
    match_index: Option<usize>,
    _subscriptions: Vec<Subscription>,
}

impl TagsInput {
    pub fn new(
        tags: Vec<String>,
        options: TagsOptions,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        let input =
            cx.new(|cx| InputState::new(window, cx).placeholder(options.placeholder.clone()));

        let _subscriptions = vec![cx.subscribe_in(
            &input,
            window,
            |this, input, event: &InputEvent, window, cx| {
                let value = input.read(cx).value().to_string();

                match event {
                    InputEvent::Change => {
                        // Pasted (or typed) separators split into tags straight away.
                        if value.contains(',') {
                            for part in value.split(',') {
                                this.add_tag(part, cx);
                            }
                            this.clear_input(window, cx);
                        } else {
                            this.update_matches(&value);
                        }
                        cx.notify();
                    }
                    InputEvent::PressEnter { .. } => this.commit(&value, window, cx),
                    // Leaving the field keeps what was typed rather than dropping it.
                    InputEvent::Blur => this.commit(&value, window, cx),
                    _ => {}
                }
            },
        )];

        Self {
            tags,
            input,
            options,
            matches: Vec::new(),
            match_index: None,
            _subscriptions,
        }
    }

    pub fn tags(&self) -> &[String] {
        &self.tags
    }

    fn full(&self) -> bool {
        self.options.max_tags > 0 && self.tags.len() >= self.options.max_tags
    }

    fn update_matches(&mut self, value: &str) {
        self.match_index = None;

        if self.options.autocomplete.is_empty()
            || self.full()
            || value.is_empty()
            || value.chars().count() < self.options.min_chars
        {
            self.matches.clear();
            return;
        }

        let needle = value.to_lowercase();

        self.matches = self
            .options
            .autocomplete
            .iter()
            .filter(|candidate| candidate.to_lowercase().contains(&needle))
            .filter(|candidate| !self.options.only_unique || !self.tags.contains(candidate))
            .cloned()
            .collect();
    }

    fn clear_input(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.matches.clear();
        self.match_index = None;
        self.input
            .update(cx, |input, cx| input.set_value("", window, cx));
    }

    // Enter and blur: the highlighted suggestion wins, then (when only suggestions are
    // allowed) the first one, then whatever was typed.
    fn commit(&mut self, typed: &str, window: &mut Window, cx: &mut Context<Self>) {
        let chosen = self
            .match_index
            .and_then(|index| self.matches.get(index).cloned())
            .or_else(|| {
                if self.options.only_autocomplete {
                    self.matches.first().cloned()
                } else {
                    Some(typed.to_string())
                }
            });

        if let Some(tag) = chosen
            && self.add_tag(&tag, cx)
        {
            self.clear_input(window, cx);
        }
    }

    fn add_tag(&mut self, tag: &str, cx: &mut Context<Self>) -> bool {
        let tag = tag.trim();

        if tag.is_empty()
            || self.full()
            || (self.options.only_unique && self.tags.iter().any(|t| t == tag))
            || (self.options.only_autocomplete
                && !self.options.autocomplete.iter().any(|a| a == tag))
        {
            return false;
        }

        self.tags.push(tag.to_string());
        cx.notify();
        true
    }

    fn remove_tag(&mut self, index: usize, cx: &mut Context<Self>) {
        if index < self.tags.len() {
            self.tags.remove(index);
            self.matches.clear();
            cx.notify();
        }
    }

    fn key_down(&mut self, event: &KeyDownEvent, window: &mut Window, cx: &mut Context<Self>) {
        let empty = self.input.read(cx).value().is_empty();

        match event.keystroke.key.as_str() {
            // Backspace/Delete on an empty field takes the last tag back.
            "backspace" | "delete" if empty && !self.tags.is_empty() => {
                self.tags.pop();
                self.matches.clear();
                cx.stop_propagation();
            }
            "down" if !self.matches.is_empty() => {
                self.match_index = Some(match self.match_index {
                    Some(index) if index + 1 < self.matches.len() => index + 1,
                    _ => 0,
                });
                cx.stop_propagation();
            }
            "up" if !self.matches.is_empty() => {
                self.match_index = Some(match self.match_index {
                    Some(index) if index > 0 => index - 1,
                    _ => self.matches.len() - 1,
                });
                cx.stop_propagation();
            }
            "escape" if !self.matches.is_empty() => {
                self.matches.clear();
                self.match_index = None;
                cx.stop_propagation();
            }
            _ => return,
        }

        let _ = window;
        cx.notify();
    }
}

impl Render for TagsInput {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let border = cx.theme().border;
        let full = self.full();

        let chips = self.tags.iter().enumerate().map(|(index, tag)| {
            h_flex()
                .gap_1()
                .px_1p5()
                .py_0p5()
                .rounded(px(2.))
                .bg(rgb(0x3f3f46))
                .text_color(rgb(0xe4e4e7))
                .text_sm()
                .child(SharedString::from(tag.clone()))
                .child(
                    div()
                        .id(("remove-tag", index))
                        .cursor_pointer()
                        .child("×")
                        .on_click(cx.listener(move |this, _, _, cx| this.remove_tag(index, cx))),
                )
        });

        let suggestions = (!self.matches.is_empty()).then(|| {
            v_flex()
                .id("tag-matches")
                .mt_1()
                .max_h(px(310.))
                .overflow_y_scroll()
                .rounded(px(2.))
                .border_1()
                .border_color(border)
                .bg(colors.overlay)
                .children(self.matches.iter().enumerate().map(|(index, candidate)| {
                    let focused = self.match_index == Some(index);
                    let value = candidate.clone();

                    div()
                        .id(("tag-match", index))
                        .p_1()
                        .cursor_pointer()
                        .text_sm()
                        .text_color(if focused { white().into() } else { colors.text })
                        .when(focused, |this| this.bg(rgb(0x000000)))
                        .hover(|style| style.bg(rgb(0x000000)).text_color(white()))
                        .on_click(cx.listener(move |this, _, window, cx| {
                            if this.add_tag(&value, cx) {
                                this.clear_input(window, cx);
                            }
                        }))
                        .child(SharedString::from(candidate.clone()))
                }))
        });

        v_flex()
            .w_full()
            .on_key_down(cx.listener(Self::key_down))
            .child(
                h_flex()
                    .flex_wrap()
                    .items_center()
                    .gap_1()
                    .px_1()
                    .py_1()
                    .rounded_md()
                    .border_1()
                    .border_color(border)
                    .children(chips)
                    // At the limit the field goes quiet, like the original's read-only input.
                    .when(!full, |this| {
                        this.child(
                            div()
                                .flex_1()
                                .min_w(px(120.))
                                .child(Input::new(&self.input).appearance(false)),
                        )
                    }),
            )
            .children(suggestions)
    }
}

/// Read the tags out of a field from outside its own update.
pub fn tags_of(field: &Entity<TagsInput>, cx: &App) -> Vec<String> {
    field.read(cx).tags().to_vec()
}
