//! The smart-playlist rule editor (`SmartPlaylistDialog.svelte`).

use std::rc::Rc;

use gpui_kit::assets::IconName;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::checkbox::Checkbox;
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::{Disableable as _, WindowExt as _, h_flex, v_flex};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    App, AppContext as _, Context, Entity, IntoElement, ParentElement as _, Render, SharedString,
    Styled as _, Subscription, Window, div, px,
};
use serde_json::{Value, json};

use super::Choice;
use crate::model::{SmartCriteria, SmartRule};
use crate::store::Store;
use crate::ui::{icon_button, palette};

// Fields a rule can match on. The second item is the field name sent to the API.
const MATCH_FIELDS: &[(&str, &str)] = &[
    ("Album", "album"),
    ("Album Artist", "albumArtist"),
    ("Artist", "artist"),
    ("Bit Rate", "bitRate"),
    ("BPM", "bpm"),
    ("Description", "description"),
    ("Compilation", "compilation"),
    ("Composer", "composer"),
    ("Date Added", "dateAdded"),
    ("Date Modified", "dateModified"),
    ("Disc Number", "discNumber"),
    ("Genre", "genre"),
    ("Kind", "kind"),
    ("Last Played", "playDate"),
    ("Location", "location"),
    ("Media Type", "mediaType"),
    ("Name", "name"),
    ("Playlist", "playlist"),
    ("Plays", "playCount"),
    ("Rating", "rating"),
    ("Sample Rate", "sampleRate"),
    ("Season", "season"),
    ("Show", "show"),
    ("Size", "size"),
    ("Total Time", "totalTime"),
    ("Track Number", "mediaNumber"),
    ("Year", "year"),
];

const OPERATORS: &[(&str, &str)] = &[
    ("contains", "regex"),
    ("is", "eq"),
    ("is not", "ne"),
    ("is greater than", "gt"),
    ("is less than", "lt"),
    ("is in the range", "range"),
];

// The Media Type field matches the numeric MediaType enum, so its value is a select of the
// established media types (not free text) and only "is" / "is not" apply.
const MEDIA_TYPE_FIELD: &str = "mediaType";

const MEDIA_TYPE_OPTIONS: &[(&str, &str)] = &[
    ("Audio Track", "0"),
    ("Video Track", "1"),
    ("Playlist", "2"),
    ("Album", "3"),
    ("Collection", "4"),
    ("YouTube", "5"),
];

const MEDIA_TYPE_OPERATORS: &[(&str, &str)] = &[("is", "eq"), ("is not", "ne")];

const LIMIT_UNITS: &[(&str, &str)] = &[
    ("items", "items"),
    ("minutes", "minutes"),
    ("hours", "hours"),
    ("MB", "MB"),
    ("GB", "GB"),
];

// "selected by" — encoded as "field:direction", or "random". Decoded into a sort rule.
const SELECTED_BY: &[(&str, &str)] = &[
    ("random", "random"),
    ("album", "album:1"),
    ("artist", "artist:1"),
    ("name", "name:1"),
    ("genre", "genre:1"),
    ("highest rating", "rating:-1"),
    ("lowest rating", "rating:1"),
    ("most recently added", "dateAdded:-1"),
    ("least recently added", "dateAdded:1"),
    ("most recently played", "playDate:-1"),
    ("least recently played", "playDate:1"),
    ("most often played", "playCount:-1"),
    ("least often played", "playCount:1"),
];

fn plain(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

struct MatchRow {
    field: Choice,
    operator: Choice,
    type_operator: Choice,
    media_type: Choice,
    value: Entity<InputState>,
    value2: Entity<InputState>,
}

pub struct SmartDialog {
    match_enabled: bool,
    rows: Vec<MatchRow>,
    limit_enabled: bool,
    limit_value: Entity<InputState>,
    limit_unit: Choice,
    selected_by: Choice,
    on_save: Rc<dyn Fn(Vec<SmartRule>, &mut Window, &mut App)>,
    _subscriptions: Vec<Subscription>,
}

pub fn open(
    title: &'static str,
    initial: Vec<SmartRule>,
    on_save: impl Fn(Vec<SmartRule>, &mut Window, &mut App) + 'static,
    window: &mut Window,
    cx: &mut App,
) {
    let view = cx.new(|cx| SmartDialog::new(initial, Rc::new(on_save), window, cx));

    window.open_dialog(cx, move |dialog, _, _| {
        dialog.title(title).w(px(680.)).child(view.clone())
    });
}

/// Edit the rules of an existing smart playlist (the gear beside it in the sidebar).
pub fn open_for_playlist(store: &Entity<Store>, id: &str, window: &mut Window, cx: &mut App) {
    let rules = store
        .read(cx)
        .db
        .get(id)
        .map(|m| m.smart_query.clone())
        .unwrap_or_default();

    let store = store.clone();
    let id = id.to_string();

    open(
        "Edit Smart Playlist",
        rules,
        move |rules, _, cx| {
            store.update(cx, |store, cx| store.update_playlist_rules(&id, rules, cx))
        },
        window,
        cx,
    );
}

impl SmartDialog {
    fn new(
        rules: Vec<SmartRule>,
        on_save: Rc<dyn Fn(Vec<SmartRule>, &mut Window, &mut App)>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        let limit = rules.iter().find(|r| r.operation == "limit").cloned();
        let sort = rules.iter().find(|r| r.operation == "sort").cloned();
        let matches: Vec<&SmartRule> = rules.iter().filter(|r| r.operation == "match").collect();

        let limit_value = limit
            .as_ref()
            .map(|r| plain(&r.criteria.value))
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| "25".to_string());

        let limit_unit = limit
            .as_ref()
            .map(|r| r.criteria.op.clone())
            .filter(|op| !op.is_empty())
            .unwrap_or_else(|| "items".to_string());

        let selected_by = match &sort {
            Some(rule) if rule.criteria.op == "random" => "random".to_string(),
            Some(rule) => format!("{}:{}", rule.field, plain(&rule.criteria.value)),
            None => "random".to_string(),
        };

        let mut dialog = Self {
            // Enable the match section when there are match rules, or when starting fresh
            // (no rules at all) so the visible default row is actually captured on save.
            match_enabled: !matches.is_empty() || rules.is_empty(),
            rows: Vec::new(),
            limit_enabled: limit.is_some(),
            limit_value: cx.new(|cx| InputState::new(window, cx).default_value(limit_value)),
            limit_unit: Choice::new(LIMIT_UNITS, &limit_unit, window, cx),
            selected_by: Choice::new(SELECTED_BY, &selected_by, window, cx),
            on_save,
            _subscriptions: Vec::new(),
        };

        for rule in matches {
            let (value, value2) = match &rule.criteria.value {
                Value::Array(range) => (
                    range.first().map(plain).unwrap_or_default(),
                    range.get(1).map(plain).unwrap_or_default(),
                ),
                other => (plain(other), String::new()),
            };

            dialog.add_row(&rule.field, &rule.criteria.op, &value, &value2, window, cx);
        }

        if dialog.rows.is_empty() {
            dialog.add_row("artist", "regex", "", "", window, cx);
        }

        dialog
    }

    fn add_row(
        &mut self,
        field: &str,
        op: &str,
        value: &str,
        value2: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let is_type = field == MEDIA_TYPE_FIELD;

        let row = MatchRow {
            field: Choice::new(MATCH_FIELDS, field, window, cx),
            operator: Choice::new(OPERATORS, if is_type { "regex" } else { op }, window, cx),
            // Media-type rows only support is / is not; a stale operator snaps to "is".
            type_operator: Choice::new(
                MEDIA_TYPE_OPERATORS,
                if is_type && op == "ne" { "ne" } else { "eq" },
                window,
                cx,
            ),
            media_type: Choice::new(
                MEDIA_TYPE_OPTIONS,
                if is_type { value } else { "" },
                window,
                cx,
            ),
            value: cx.new(|cx| {
                InputState::new(window, cx).default_value(if is_type { "" } else { value })
            }),
            value2: cx.new(|cx| InputState::new(window, cx).default_value(value2)),
        };

        // The field and operator decide which value controls show.
        self._subscriptions
            .push(cx.observe(row.field.state(), |_, _, cx| cx.notify()));
        self._subscriptions
            .push(cx.observe(row.operator.state(), |_, _, cx| cx.notify()));

        self.rows.push(row);
        cx.notify();
    }

    fn build_rules(&self, cx: &App) -> Vec<SmartRule> {
        let mut rules = Vec::new();

        if self.match_enabled {
            for row in &self.rows {
                let field = row.field.value(cx);

                if field == MEDIA_TYPE_FIELD {
                    let value = row.media_type.value(cx);

                    if let Ok(kind) = value.parse::<i64>() {
                        rules.push(SmartRule {
                            operation: "match".to_string(),
                            field,
                            criteria: SmartCriteria {
                                op: row.type_operator.value(cx),
                                value: json!(kind),
                            },
                        });
                    }

                    continue;
                }

                let op = row.operator.value(cx);
                let value = row.value.read(cx).value().to_string();

                if field.is_empty() || op.is_empty() || value.is_empty() {
                    continue;
                }

                rules.push(SmartRule {
                    operation: "match".to_string(),
                    field,
                    criteria: SmartCriteria {
                        value: if op == "range" {
                            json!([value, row.value2.read(cx).value().to_string()])
                        } else {
                            json!(value)
                        },
                        op,
                    },
                });
            }
        }

        if self.limit_enabled {
            let amount = self
                .limit_value
                .read(cx)
                .value()
                .trim()
                .parse::<f64>()
                .unwrap_or(0.);

            rules.push(SmartRule {
                operation: "limit".to_string(),
                field: String::new(),
                criteria: SmartCriteria {
                    op: self.limit_unit.value(cx),
                    value: json!(amount),
                },
            });

            let selected_by = self.selected_by.value(cx);

            rules.push(match selected_by.split_once(':') {
                Some((field, direction)) => SmartRule {
                    operation: "sort".to_string(),
                    field: field.to_string(),
                    criteria: SmartCriteria {
                        op: "none".to_string(),
                        value: json!(direction.parse::<i64>().unwrap_or(1)),
                    },
                },
                None => SmartRule {
                    operation: "sort".to_string(),
                    field: String::new(),
                    criteria: SmartCriteria {
                        op: "random".to_string(),
                        value: json!(1),
                    },
                },
            });
        }

        rules
    }
}

impl Render for SmartDialog {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let match_enabled = self.match_enabled;
        let limit_enabled = self.limit_enabled;

        let rows: Vec<_> = self
            .rows
            .iter()
            .enumerate()
            .map(|(index, row)| {
                let is_type = row.field.value(cx) == MEDIA_TYPE_FIELD;
                let is_range = row.operator.value(cx) == "range";

                h_flex()
                    .gap_2()
                    .items_center()
                    .child(div().w(px(150.)).child(row.field.element()))
                    .child(div().w(px(150.)).child(if is_type {
                        row.type_operator.element()
                    } else {
                        row.operator.element()
                    }))
                    .map(|this| {
                        if is_type {
                            this.child(div().flex_1().child(row.media_type.element()))
                        } else {
                            this.child(
                                div()
                                    .flex_1()
                                    .child(Input::new(&row.value).disabled(!match_enabled)),
                            )
                            .when(is_range, |this| {
                                this.child(div().text_color(colors.text).child("to")).child(
                                    div()
                                        .flex_1()
                                        .child(Input::new(&row.value2).disabled(!match_enabled)),
                                )
                            })
                        }
                    })
                    .child(
                        Button::new(SharedString::from(format!("remove-rule-{index}")))
                            .ghost()
                            .label("−")
                            .disabled(!match_enabled)
                            .on_click(cx.listener(move |this, _, window, cx| {
                                this.rows.remove(index);
                                if this.rows.is_empty() {
                                    this.add_row("artist", "regex", "", "", window, cx);
                                }
                                cx.notify();
                            })),
                    )
                    .child(
                        icon_button(
                            SharedString::from(format!("add-rule-{index}")),
                            IconName::Plus,
                        )
                        .disabled(!match_enabled)
                        .on_click(cx.listener(|this, _, window, cx| {
                            this.add_row("artist", "regex", "", "", window, cx)
                        })),
                    )
            })
            .collect();

        v_flex()
            .gap_4()
            .child(
                Checkbox::new("smart-match")
                    .label("Match the following rule:")
                    .checked(match_enabled)
                    .on_change(cx.listener(|this, checked: &bool, _, cx| {
                        this.match_enabled = *checked;
                        cx.notify();
                    })),
            )
            .child(
                v_flex()
                    .gap_2()
                    .when(!match_enabled, |this| this.opacity(0.4))
                    .children(rows),
            )
            .child(
                h_flex()
                    .gap_2()
                    .items_center()
                    .flex_wrap()
                    .child(
                        Checkbox::new("smart-limit")
                            .label("Limit to")
                            .checked(limit_enabled)
                            .on_change(cx.listener(|this, checked: &bool, _, cx| {
                                this.limit_enabled = *checked;
                                cx.notify();
                            })),
                    )
                    .child(
                        div()
                            .w(px(72.))
                            .child(Input::new(&self.limit_value).disabled(!limit_enabled)),
                    )
                    .child(
                        div()
                            .w(px(120.))
                            .when(!limit_enabled, |this| this.opacity(0.4))
                            .child(self.limit_unit.element()),
                    )
                    .child(div().text_color(colors.text).child("selected by"))
                    .child(
                        div()
                            .w(px(200.))
                            .when(!limit_enabled, |this| this.opacity(0.4))
                            .child(self.selected_by.element()),
                    ),
            )
            .child(
                h_flex()
                    .justify_end()
                    .gap_2()
                    .child(
                        Button::new("smart-cancel")
                            .label("Cancel")
                            .on_click(|_, window, cx| window.close_dialog(cx)),
                    )
                    .child(
                        Button::new("smart-ok")
                            .primary()
                            .label("OK")
                            .on_click(cx.listener(|this, _, window, cx| {
                                let rules = this.build_rules(cx);
                                (this.on_save)(rules, window, cx);
                                window.close_dialog(cx);
                            })),
                    ),
            )
    }
}
