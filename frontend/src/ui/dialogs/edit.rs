//! The info/edit dialog (`AppMediaEditDialog.svelte` with `AppImgCarousel.svelte`):
//! collections, permissions, artwork, subtitles and free-form metadata for one item or a
//! selection.

use std::collections::VecDeque;
use std::path::PathBuf;

use gpui_kit::assets::IconName;
use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::checkbox::Checkbox;
use gpui_kit::component::input::{Input, InputEvent, InputState, Textarea, TextareaState};
use gpui_kit::component::progress::Progress;
use gpui_kit::component::spinner::Spinner;
use gpui_kit::component::{Disableable as _, Icon, Sizable as _, WindowExt as _, h_flex, v_flex};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    App, AppContext as _, Context, Entity, ExternalPaths, InteractiveElement as _, IntoElement,
    ParentElement as _, PathPromptOptions, Render, SharedString, StatefulInteractiveElement as _,
    Styled as _, Subscription, WeakEntity, Window, div, px, rgba,
};
use serde_json::{Value, json};

use super::{Choice, artwork_search};
use crate::gql;
use crate::model::{Media, TransferFollowUp, media_type, position_type, role, update_type};
use crate::store::{Store, ToastKind};
use crate::transcribe::{self, MODELS};
use crate::ui::tags::{TagsInput, TagsOptions, tags_of};
use crate::ui::{artwork, fallback_art, icon_button, palette};
use crate::util::{SUBTITLE_FALLBACK_LANG, subtitle_file_name};

// Owned by the server; shown but not editable.
const FROZEN_META: [&str; 6] = [
    "location",
    "playDate",
    "playCount",
    "size",
    "totalTime",
    "kind",
];

// First-class fields: editable, but never deletable.
const FIXED_FIELDS: [&str; 4] = ["name", "tags", "description", "artwork"];

pub fn open(store: &Entity<Store>, media: Vec<Media>, window: &mut Window, cx: &mut App) {
    let Some(first) = media.first().filter(|m| !m.id.is_empty()).cloned() else {
        return;
    };

    store.update(cx, |store, cx| {
        store.edit_media = media.clone();
        store.get_users(cx);
        store.get_collections(cx);
    });

    let title = SharedString::from(format!("Editing {}", first.name));
    let view = cx.new(|cx| EditDialog::new(store.clone(), media, window, cx));

    window.open_dialog(cx, move |dialog, _, _| {
        // Enter belongs to the fields (it adds a tag or a metadata field), so it must not
        // also confirm the dialog shut.
        dialog
            .title(title.clone())
            .w(px(640.))
            .on_ok(|_, _, _| false)
            .child(view.clone())
    });
}

struct Field {
    name: String,
    /// List values are edited as chips; everything else as text.
    tags: Option<Entity<TagsInput>>,
    /// The description is edited as multi-line text.
    area: Option<Entity<TextareaState>>,
    /// Boolean values are edited as a checkbox.
    toggle: Option<bool>,
    input: Entity<InputState>,
    original: String,
    /// Added in this dialog rather than loaded from the item.
    added: bool,
    deleted: bool,
}

impl Field {
    fn text(&self, cx: &App) -> String {
        if let Some(on) = self.toggle {
            return on.to_string();
        }

        match (&self.tags, &self.area) {
            (Some(tags), _) => tags_of(tags, cx).join(", "),
            (None, Some(area)) => area.read(cx).value().to_string(),
            (None, None) => self.input.read(cx).value().to_string(),
        }
    }
}

fn list_options(name: &str) -> TagsOptions {
    TagsOptions {
        placeholder: format!("Add {name}"),
        only_unique: true,
        ..Default::default()
    }
}

fn as_text(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        Value::Null => String::new(),
        Value::Array(items) => items.iter().map(as_text).collect::<Vec<_>>().join(", "),
        other => other.to_string(),
    }
}

// The subtitle's language rides in its file name: `<name>_<lang>.vtt`.
fn subtitle_lang(uri: &str) -> String {
    let file = uri
        .split('?')
        .next()
        .unwrap_or("")
        .rsplit('/')
        .next()
        .unwrap_or("");

    file.strip_suffix(".vtt")
        .and_then(|stem| stem.rsplit_once('_'))
        .map(|(_, lang)| lang.to_lowercase())
        .filter(|lang| {
            (2..=12).contains(&lang.len())
                && lang.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        })
        .unwrap_or_else(|| SUBTITLE_FALLBACK_LANG.to_string())
}

// What the API stores for an artwork entry: the path under the bucket's artwork folder.
fn artwork_key(url: &str) -> String {
    format!("/artwork/{}", url.rsplit("/artwork/").next().unwrap_or(url))
}

// A video's ID, as opposed to the playlist ID an album made from a YouTube playlist carries.
fn youtube_video_id(media: &Media) -> Option<String> {
    let id = media.meta_str("youtubeID");

    (id.len() == 11
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'))
    .then_some(id)
}

// Try each thumbnail URL in turn (not every video has the largest size) and hand the first
// one that downloads to the dialog as its cover.
fn fetch_youtube_thumbnail(
    store: &mut Store,
    mut urls: VecDeque<String>,
    view: WeakEntity<EditDialog>,
    cx: &mut Context<Store>,
) {
    let Some(url) = urls.pop_front() else {
        store.toast(ToastKind::Error, "Couldn't get the YouTube thumbnail", cx);
        view.update(cx, |this, cx| {
            this.grabbing_thumbnail = false;
            cx.notify();
        })
        .ok();
        return;
    };

    store.query(
        gql::FETCH_ARTWORK,
        json!({ "url": url }),
        cx,
        move |store, result, cx| {
            let file = result
                .ok()
                .and_then(|data| artwork_search::save_data_url(data["fetchArtwork"].as_str()?));

            match file {
                // The upload goes through the store, which is still being updated here.
                Some(file) => cx.defer(move |cx| {
                    view.update(cx, |this, cx| {
                        this.grabbing_thumbnail = false;
                        this.upload_artwork(vec![file], true, cx);
                        cx.notify();
                    })
                    .ok();
                }),
                None => fetch_youtube_thumbnail(store, urls, view, cx),
            }
        },
    );
}

pub struct EditDialog {
    store: Entity<Store>,
    media_ids: Vec<String>,
    first: Media,
    fields: Vec<Field>,
    art_list: Vec<String>,
    art_index: usize,
    /// The item's artwork as last seen, to notice an upload landing.
    art_seen: Vec<String>,
    collection: Choice,
    collection_count: usize,
    position: Choice,
    user: Choice,
    user_count: usize,
    permissions: Entity<TagsInput>,
    recursive: bool,
    new_field: Entity<InputState>,
    /// The type a field added from "New Field" gets: text, list or toggle.
    new_field_type: Choice,
    subtitle_lang: Entity<InputState>,
    /// The Whisper model subtitles are generated with.
    subtitle_model: Choice,
    grabbing_art: bool,
    grabbing_thumbnail: bool,
    _subscriptions: Vec<Subscription>,
}

impl EditDialog {
    fn new(
        store: Entity<Store>,
        media: Vec<Media>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        let first = media[0].clone();
        let media_ids = media.iter().map(|m| m.id.clone()).collect();

        let mut fields = Vec::new();
        let mut add = |name: &str, value: &Value, cx: &mut Context<Self>| {
            let text = as_text(value);

            let tags = value.as_array().map(|items| {
                let items = items.iter().map(as_text).collect();
                cx.new(|cx| TagsInput::new(items, list_options(name), window, cx))
            });

            let area = (name == "description")
                .then(|| cx.new(|cx| TextareaState::new(window, cx).default_value(text.clone())));

            fields.push(Field {
                name: name.to_string(),
                tags,
                area,
                toggle: value.as_bool(),
                input: cx.new(|cx| InputState::new(window, cx).default_value(text.clone())),
                original: text,
                added: false,
                deleted: false,
            });
        };

        add("tags", &json!(first.tags), cx);
        add("name", &json!(first.name), cx);
        add("description", &json!(first.description), cx);

        for entry in &first.metadata {
            add(&entry.name, &entry.value, cx);
        }

        // Show the language of the subtitle already on the media, so replacing it keeps the
        // same one unless it is deliberately changed.
        let subtitle = first.meta_str("subtitle");
        let lang = if subtitle.is_empty() {
            SUBTITLE_FALLBACK_LANG.to_string()
        } else {
            subtitle_lang(&subtitle)
        };

        let (collections, users) = {
            let state = store.read(cx);
            (Self::collection_options(state), Self::user_options(state))
        };

        // Collections and users are refreshed when the dialog opens; rebuild the pickers
        // when the answer arrives. An upload landing also shows up here as new artwork.
        let new_field = cx.new(|cx| InputState::new(window, cx).placeholder("New Field"));

        // Enter in the "New Field" box adds the field, like its + button.
        let add_on_enter = cx.subscribe_in(
            &new_field,
            window,
            |this, _, event: &InputEvent, window, cx| {
                if matches!(event, InputEvent::PressEnter { .. }) {
                    this.add_field(window, cx);
                }
            },
        );

        let _subscriptions = vec![
            add_on_enter,
            cx.observe_in(&store, window, |this, store, window, cx| {
                let state = store.read(cx);
                let collections = Self::collection_options(state);
                let users = Self::user_options(state);
                let artwork = state
                    .edit_media
                    .first()
                    .map(|m| m.artwork.clone())
                    .unwrap_or_default();

                if collections.len() != this.collection_count {
                    this.collection_count = collections.len();
                    this.collection = Choice::searchable(collections, "", window, cx);
                }

                if users.len() != this.user_count {
                    this.user_count = users.len();
                    this.user = Choice::searchable(users, "", window, cx);
                }

                if artwork != this.art_seen {
                    this.art_seen = artwork.clone();
                    this.art_list = artwork;
                    this.art_index = 0;
                }

                cx.notify();
            }),
        ];

        Self {
            collection_count: collections.len(),
            collection: Choice::searchable(collections, "", window, cx),
            position: Choice::new(
                &[("Front", "0"), ("Back", "1")],
                &position_type::FRONT.to_string(),
                window,
                cx,
            ),
            user_count: users.len(),
            user: Choice::searchable(users, "", window, cx),
            permissions: cx.new(|cx| {
                TagsInput::new(
                    Vec::new(),
                    TagsOptions {
                        placeholder: "Add permissions".to_string(),
                        max_tags: 5,
                        only_unique: true,
                        autocomplete: ["read", "write", "admin"].map(String::from).to_vec(),
                        only_autocomplete: true,
                        min_chars: 1,
                    },
                    window,
                    cx,
                )
            }),
            recursive: false,
            new_field,
            new_field_type: Choice::new(
                &[("Text", "text"), ("List", "list"), ("Toggle", "toggle")],
                "text",
                window,
                cx,
            ),
            subtitle_lang: cx.new(|cx| InputState::new(window, cx).default_value(lang)),
            subtitle_model: Choice::new(
                &MODELS.map(|m| (m.label, m.id)),
                transcribe::default_model(),
                window,
                cx,
            ),
            grabbing_art: false,
            grabbing_thumbnail: false,
            art_list: first.artwork.clone(),
            art_seen: first.artwork.clone(),
            art_index: 0,
            store,
            media_ids,
            first,
            fields,
            _subscriptions,
        }
    }

    fn collection_options(state: &Store) -> Vec<(String, String)> {
        state
            .collections
            .iter()
            .map(|c| (c.name.clone(), c.id.clone()))
            .collect()
    }

    fn user_options(state: &Store) -> Vec<(String, String)> {
        state
            .users
            .iter()
            .map(|u| (u.username.clone(), u.id.clone()))
            .collect()
    }

    /// The item as the store currently holds it (it changes under the dialog as edits land).
    fn current(&self, cx: &App) -> Media {
        self.store
            .read(cx)
            .edit_media
            .first()
            .cloned()
            .unwrap_or_else(|| self.first.clone())
    }

    fn add_field(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let raw = self.new_field.read(cx).value().trim().to_string();

        // The type comes from the picker, or from a shortcut prefix on the name: "@" for a
        // list, "?" for a toggle.
        let (name, kind) = if let Some(name) = raw.strip_prefix('@') {
            (name.to_string(), "list".to_string())
        } else if let Some(name) = raw.strip_prefix('?') {
            (name.to_string(), "toggle".to_string())
        } else {
            (raw, self.new_field_type.value(cx))
        };

        if !name.is_empty() && !self.fields.iter().any(|f| f.name == name) {
            let tags = (kind == "list")
                .then(|| cx.new(|cx| TagsInput::new(Vec::new(), list_options(&name), window, cx)));

            self.fields.push(Field {
                name,
                tags,
                area: None,
                toggle: (kind == "toggle").then_some(false),
                input: cx.new(|cx| InputState::new(window, cx)),
                original: String::new(),
                added: true,
                deleted: false,
            });
        }

        self.new_field
            .update(cx, |input, cx| input.set_value("", window, cx));
        cx.notify();
    }

    fn toggle_delete(&mut self, name: &str, cx: &mut Context<Self>) {
        // A field added in this dialog is simply dropped again; one the item already has is
        // marked for deletion, and unmarked on a second press.
        if let Some(index) = self.fields.iter().position(|f| f.name == name) {
            if self.fields[index].added {
                self.fields.remove(index);
            } else {
                self.fields[index].deleted = !self.fields[index].deleted;
            }
        }

        cx.notify();
    }

    fn submit(&mut self, cx: &mut Context<Self>) {
        let mut updates: Vec<Value> = Vec::new();

        for field in &self.fields {
            let text = field.text(cx);

            let edit = if field.deleted {
                update_type::DELETE
            } else if field.added {
                update_type::ADD
            } else if text != field.original {
                update_type::EDIT
            } else {
                continue;
            };

            let value = match (&field.tags, field.toggle) {
                (Some(tags), _) => json!(tags_of(tags, cx)),
                (None, Some(on)) => json!(on),
                (None, None) => json!(text),
            };

            updates.push(json!({ "name": field.name, "value": value, "edit": edit }));
        }

        if self.art_list.len() != self.current(cx).artwork.len() {
            updates.push(json!({
                "name": "artwork",
                "edit": update_type::EDIT,
                "value": self.art_list.iter().map(|a| artwork_key(a)).collect::<Vec<_>>()
            }));
        }

        if updates.is_empty() {
            return;
        }

        let ids = self.media_ids.clone();
        self.store
            .update(cx, |store, cx| store.update_media(ids, updates, cx));

        // What was just sent is the new baseline.
        for field in self.fields.iter_mut() {
            field.original = field.text(cx);
            field.added = false;
        }
        self.fields.retain(|f| !f.deleted);
        cx.notify();
    }

    // `as_cover` uploads a single image under the `_cover` key and puts it first, replacing
    // whatever cover the list had, instead of appending it as extra artwork.
    fn upload_artwork(&mut self, files: Vec<PathBuf>, as_cover: bool, cx: &mut Context<Self>) {
        let id = self.first.id.clone();

        let images: Vec<(String, PathBuf)> = files
            .into_iter()
            .take(if as_cover { 1 } else { usize::MAX })
            .filter_map(|file| {
                let ext = file.extension()?.to_str()?.to_lowercase();
                matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp" | "gif")
                    .then_some((ext, file))
            })
            .enumerate()
            .map(|(index, (ext, file))| {
                // Only the very first image claims the `_cover` key; anything added on top
                // of an existing image gets its own `_meta` key, otherwise it would
                // overwrite the cover.
                let position = if as_cover {
                    0
                } else {
                    self.art_list.len() + index
                };

                let name = if position >= 1 {
                    format!("{id}_meta{}.{ext}", position - 1)
                } else {
                    format!("{id}_cover.{ext}")
                };

                (name, file)
            })
            .collect();

        if images.is_empty() {
            return;
        }

        let names: Vec<String> = images.iter().map(|(name, _)| name.clone()).collect();
        let media_ids = self.media_ids.clone();

        // Each upload carries the artwork list as it will stand once that upload lands, so
        // a batch doesn't have earlier files dropped by the last one to finish.
        let mut pending: Vec<String> = self
            .art_list
            .iter()
            .map(|a| artwork_key(a))
            .filter(|a| !as_cover || !a.contains(&format!("{id}_cover.")))
            .collect();

        self.store.update(cx, |store, cx| {
            store.query(
                gql::CREATE_ART_URLS,
                json!({ "fileNames": names }),
                cx,
                move |store, result, cx| {
                    let Ok(data) = result else {
                        store.toast(ToastKind::Error, "Could not start the artwork upload", cx);
                        return;
                    };

                    let urls = data["createArtUrls"]
                        .as_array()
                        .cloned()
                        .unwrap_or_default();

                    for ((name, file), url) in images.into_iter().zip(urls) {
                        let Some(url) = url.as_str() else { continue };
                        let queued = format!("/artwork/queue/{name}");

                        if as_cover {
                            pending.insert(0, queued);
                        } else {
                            pending.push(queued);
                        }

                        store.add_upload(
                            file,
                            url.to_string(),
                            TransferFollowUp::Artwork {
                                media_ids: media_ids.clone(),
                                art_list: pending.clone(),
                            },
                            cx,
                        );
                    }
                },
            );
        });
    }

    fn pick_artwork(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let picked = cx.prompt_for_paths(PathPromptOptions {
            files: true,
            directories: false,
            multiple: true,
            prompt: None,
        });

        cx.spawn_in(window, async move |this, cx| {
            if let Ok(Ok(Some(paths))) = picked.await {
                this.update(cx, |this, cx| this.upload_artwork(paths, false, cx))
                    .ok();
            }
        })
        .detach();
    }

    fn grab_album_art(&mut self, album_id: String, cx: &mut Context<Self>) {
        if self.grabbing_art {
            return;
        }

        self.grabbing_art = true;
        cx.notify();

        let view = cx.entity().downgrade();

        self.store.update(cx, |store, cx| {
            store.query(
                gql::GET_MEDIA,
                json!({ "mediaID": album_id }),
                cx,
                move |_, result, cx| {
                    let cover = result.ok().and_then(|data| {
                        data["getMedia"]["artwork"][0].as_str().map(str::to_string)
                    });

                    view.update(cx, |this, cx| {
                        this.grabbing_art = false;
                        if let Some(cover) = cover {
                            this.art_list.push(cover);
                        }
                        cx.notify();
                    })
                    .ok();
                },
            );
        });
    }

    fn grab_youtube_thumbnail(&mut self, video_id: String, cx: &mut Context<Self>) {
        if self.grabbing_thumbnail {
            return;
        }

        self.grabbing_thumbnail = true;
        cx.notify();

        let urls = ["maxresdefault", "sddefault", "hqdefault"]
            .iter()
            .map(|size| format!("https://i.ytimg.com/vi/{video_id}/{size}.jpg"))
            .collect();
        let view = cx.entity().downgrade();

        self.store.update(cx, |store, cx| {
            fetch_youtube_thumbnail(store, urls, view, cx)
        });
    }

    fn upload_subtitle(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let lang = self.subtitle_lang.read(cx).value().trim().to_string();
        if lang.is_empty() {
            return;
        }

        let name = subtitle_file_name(&self.first.name, &lang);
        let media_ids = self.media_ids.clone();
        let store = self.store.clone();

        let picked = cx.prompt_for_paths(PathPromptOptions {
            files: true,
            directories: false,
            multiple: false,
            prompt: Some("Choose a .vtt subtitle".into()),
        });

        cx.spawn_in(window, async move |_, cx| {
            let Ok(Ok(Some(paths))) = picked.await else {
                return;
            };

            let Some(file) = paths.into_iter().next() else {
                return;
            };

            cx.update(|_, cx| {
                store.update(cx, |store, cx| {
                    store.upload_subtitle(file, name, media_ids, cx)
                });
            })
            .ok();
        })
        .detach();
    }

    // Queue local transcription for every video being edited. The jobs run in the
    // background from the notifications drawer, and each result is uploaded as that item's
    // subtitle, whether or not this dialog is still open.
    fn generate_subtitle(&mut self, cx: &mut Context<Self>) {
        let lang = self.subtitle_lang.read(cx).value().trim().to_string();
        let lang = if lang.is_empty() {
            "auto".to_string()
        } else {
            lang
        };
        let model = self.subtitle_model.value(cx);
        let videos: Vec<Media> = self
            .store
            .read(cx)
            .edit_media
            .iter()
            .filter(|m| m.media_type == media_type::VIDEO_TRACK)
            .cloned()
            .collect();

        self.store.update(cx, |store, cx| {
            store.queue_transcriptions(videos, &lang, &model, cx)
        });
    }
}

impl Render for EditDialog {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);
        let store = self.store.clone();
        let media = self.current(cx);
        let is_admin = self.store.read(cx).user.is_admin;
        let ids = self.media_ids.clone();

        let caption = |text: &'static str| {
            div()
                .py_1()
                .text_xs()
                .text_color(colors.text_muted)
                .child(text)
        };
        let rule = || div().my_3().h(px(2.)).w_full().bg(colors.separator);

        // ---- collections the item is in
        let memberships: Vec<_> = media
            .parents
            .iter()
            .filter(|p| p.parent.media_type != media_type::ALBUM)
            .map(|parent| {
                let store = store.clone();
                let ids = ids.clone();
                let parent_id = parent.parent.id.clone();

                h_flex()
                    .gap_2()
                    .items_center()
                    .child(
                        div()
                            .text_color(colors.text)
                            .child(parent.parent.name.clone()),
                    )
                    .child(
                        icon_button(
                            SharedString::from(format!("leave-{parent_id}")),
                            IconName::Trash,
                        )
                        .on_click(move |_, _, cx| {
                            store.update(cx, |store, cx| {
                                store.delete_collection(ids.clone(), &parent_id, cx)
                            })
                        }),
                    )
            })
            .collect();

        // ---- artwork
        let album_parent = media
            .parents
            .iter()
            .find(|p| p.parent.media_type == media_type::ALBUM)
            .map(|p| p.parent.id.clone());

        // Albums search by their own name; a track that belongs to no album searches by the
        // album it is tagged with, or failing that its own name.
        let find_art = match media.media_type {
            media_type::ALBUM => Some(media.name.clone()),
            media_type::AUDIO_TRACK if album_parent.is_none() => {
                let album = media.meta_str("album");
                Some(if album.is_empty() {
                    media.name.clone()
                } else {
                    album
                })
            }
            _ => None,
        };
        let youtube_id = youtube_video_id(&media).filter(|_| self.art_list.is_empty());

        let art_index = self.art_index.min(self.art_list.len().saturating_sub(1));
        let cover = artwork(
            &store,
            self.art_list.get(art_index),
            fallback_art(media.media_type),
            160.,
            window,
            cx,
        );
        let many = self.art_list.len() > 1;
        let artist = self
            .fields
            .iter()
            .find(|f| f.name == "artist")
            .map(|f| f.input.read(cx).value().to_string())
            .unwrap_or_default();

        // ---- subtitle generation: a progress bar while this item is being transcribed,
        // otherwise the model picker
        let pending = self
            .store
            .read(cx)
            .transcriptions
            .iter()
            .find(|t| t.media.id == media.id && t.state.is_pending())
            .map(|t| (t.id.clone(), t.state.describe()));

        let generator = match pending {
            Some((job_id, (label, fraction))) => h_flex()
                .gap_2()
                .items_center()
                .child(
                    v_flex()
                        .flex_1()
                        .gap_1()
                        .child(
                            div()
                                .text_xs()
                                .text_color(colors.text_muted)
                                .child(format!("{label} It keeps going if you close this.")),
                        )
                        .child(
                            Progress::new("subtitle-progress").value(fraction.unwrap_or(0.) * 100.),
                        ),
                )
                .child(
                    Button::new("subtitle-cancel")
                        .small()
                        .label("Cancel")
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.store
                                .update(cx, |store, cx| store.cancel_transcription(&job_id, cx))
                        })),
                )
                .into_any_element(),
            None => {
                let model = self.subtitle_model.value(cx);
                let hint = MODELS
                    .iter()
                    .find(|m| m.id == model && !transcribe::model_downloaded(m.id))
                    .map(|m| format!("Downloads {} MB on first use", m.size_mb))
                    .unwrap_or_else(|| "Runs on this computer".to_string());

                h_flex()
                    .gap_2()
                    .items_center()
                    .child(div().w(px(260.)).child(self.subtitle_model.element()))
                    .child(
                        div()
                            .flex_1()
                            .truncate()
                            .text_xs()
                            .text_color(colors.text_muted)
                            .child(hint),
                    )
                    .child(
                        Button::new("subtitle-generate")
                            .small()
                            .icon(Icon::new(IconName::Captions))
                            .label("Generate")
                            .tooltip(
                                "Transcribe the audio locally, in the background, and upload \
                                 it as the subtitle. Language \"auto\" detects it.",
                            )
                            .on_click(cx.listener(|this, _, _, cx| this.generate_subtitle(cx))),
                    )
                    .into_any_element()
            }
        };

        // ---- metadata rows
        let rows: Vec<_> = self
            .fields
            .iter()
            .enumerate()
            .map(|(index, field)| {
                let name = field.name.clone();
                let frozen = FROZEN_META.contains(&name.as_str());
                let removable = !frozen && !FIXED_FIELDS.contains(&name.as_str());

                h_flex()
                    .gap_2()
                    .items_end()
                    .child(
                        v_flex()
                            .flex_1()
                            .gap_1()
                            .when(field.deleted, |this| this.opacity(0.4))
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(colors.text_muted)
                                    .child(name.clone()),
                            )
                            .child(match (&field.tags, &field.area) {
                                _ if field.toggle.is_some() => {
                                    let toggled = name.clone();
                                    Checkbox::new(("meta-toggle", index))
                                        .checked(field.toggle.unwrap_or(false))
                                        .disabled(frozen || field.deleted)
                                        .on_change(cx.listener(
                                            move |this, checked: &bool, _, cx| {
                                                if let Some(f) = this
                                                    .fields
                                                    .iter_mut()
                                                    .find(|f| f.name == toggled)
                                                {
                                                    f.toggle = Some(*checked);
                                                }
                                                cx.notify();
                                            },
                                        ))
                                        .into_any_element()
                                }
                                (Some(tags), _) => tags.clone().into_any_element(),
                                (None, Some(area)) => Textarea::new(area)
                                    .h(px(120.))
                                    .disabled(field.deleted)
                                    .into_any_element(),
                                (None, None) => Input::new(&field.input)
                                    .disabled(frozen || field.deleted)
                                    .into_any_element(),
                            }),
                    )
                    .when(removable, |this| {
                        this.child(
                            icon_button(
                                ("delete-field", index),
                                if field.deleted {
                                    IconName::RefreshCw
                                } else {
                                    IconName::Trash
                                },
                            )
                            .tooltip(if field.deleted { "Restore" } else { "Delete" })
                            .on_click(
                                cx.listener(move |this, _, _, cx| this.toggle_delete(&name, cx)),
                            ),
                        )
                    })
            })
            .collect();

        v_flex()
            .gap_1()
            .child(
                v_flex()
                    .id("edit-scroll")
                    .max_h(window.viewport_size().height * 0.65)
                    .overflow_y_scroll()
                    .pr_2()
                    .child(caption("Collections"))
                    .when(memberships.is_empty(), |this| {
                        this.child(div().text_color(colors.text).child("Not in a Collection"))
                    })
                    .children(memberships)
                    .child(rule())
                    .child(caption("Add to Collection"))
                    .child(
                        h_flex()
                            .gap_2()
                            .items_center()
                            .child(
                                div().flex_1().child(
                                    self.collection
                                        .element()
                                        .placeholder("Collection")
                                        .search_placeholder("Find collection"),
                                ),
                            )
                            .child(div().w(px(120.)).child(self.position.element()))
                            .child(icon_button("add-to-collection", IconName::Plus).on_click(
                                cx.listener(|this, _, _, cx| {
                                    let collection = this.collection.value(cx);
                                    let position =
                                        this.position.value(cx).parse::<i32>().unwrap_or(0);

                                    if collection.is_empty() {
                                        return;
                                    }

                                    let ids = this.media_ids.clone();
                                    this.store.update(cx, |store, cx| {
                                        store.add_to_collection(ids, &collection, position, cx)
                                    });
                                }),
                            )),
                    )
                    .when(is_admin, |this| {
                        this.child(rule())
                            .child(caption("Add User Permissions"))
                            .child(
                                h_flex()
                                    .gap_3()
                                    .items_center()
                                    .flex_wrap()
                                    .child(
                                        div().w(px(180.)).child(
                                            self.user
                                                .element()
                                                .placeholder("User")
                                                .search_placeholder("Find user"),
                                        ),
                                    )
                                    .child(
                                        v_flex()
                                            .w(px(220.))
                                            .gap_1()
                                            .child(
                                                div()
                                                    .text_xs()
                                                    .text_color(colors.text_muted)
                                                    .child("Permissions"),
                                            )
                                            .child(self.permissions.clone()),
                                    )
                                    .child(
                                        Checkbox::new("recursive")
                                            .label("Recursive")
                                            .checked(self.recursive)
                                            .on_change(cx.listener(
                                                |this, checked: &bool, _, cx| {
                                                    this.recursive = *checked;
                                                    cx.notify();
                                                },
                                            )),
                                    )
                                    .child(
                                        Button::new("set-permissions")
                                            .small()
                                            .label("Set Permissions")
                                            .on_click(cx.listener(|this, _, _, cx| {
                                                let user = this.user.value(cx);
                                                if user.is_empty() {
                                                    return;
                                                }

                                                let roles: Vec<i32> =
                                                    tags_of(&this.permissions, cx)
                                                        .iter()
                                                        .map(|name| match name.as_str() {
                                                            "admin" => role::ADMIN,
                                                            "write" | "edit" => role::EDIT,
                                                            _ => role::READ,
                                                        })
                                                        .collect();

                                                let ids = this.media_ids.clone();
                                                let recursive = this.recursive;

                                                this.store.update(cx, |store, cx| {
                                                    store.set_permissions(
                                                        &user, ids, recursive, roles, cx,
                                                    )
                                                });
                                            })),
                                    ),
                            )
                    })
                    .child(rule())
                    .child(caption("Artwork"))
                    .child(
                        h_flex()
                            .gap_3()
                            .items_end()
                            .child(
                                h_flex()
                                    .gap_1()
                                    .items_center()
                                    .when(many, |this| {
                                        this.child(
                                            icon_button("art-previous", IconName::ChevronLeft)
                                                .disabled(art_index == 0)
                                                .on_click(cx.listener(|this, _, _, cx| {
                                                    this.art_index =
                                                        this.art_index.saturating_sub(1);
                                                    cx.notify();
                                                })),
                                        )
                                    })
                                    .child(
                                        // Images dropped here are uploaded as extra artwork.
                                        div()
                                            .id("art-drop")
                                            .relative()
                                            .size(px(162.))
                                            .border_1()
                                            .border_color(colors.button)
                                            .bg(gpui_kit::rgb(0x212125))
                                            .drag_over::<ExternalPaths>(|style, _, _, _| {
                                                style.bg(rgba(0x96000033))
                                            })
                                            .on_drop(cx.listener(
                                                |this, paths: &ExternalPaths, _, cx| {
                                                    this.upload_artwork(
                                                        paths.paths().to_vec(),
                                                        false,
                                                        cx,
                                                    )
                                                },
                                            ))
                                            .child(cover)
                                            .when(!self.art_list.is_empty(), |this| {
                                                this.child(
                                                    div().absolute().bottom_1().right_1().child(
                                                        icon_button("art-delete", IconName::Trash)
                                                            .on_click(cx.listener(
                                                                move |this, _, _, cx| {
                                                                    if art_index
                                                                        < this.art_list.len()
                                                                    {
                                                                        this.art_list
                                                                            .remove(art_index);
                                                                    }
                                                                    this.art_index = 0;
                                                                    cx.notify();
                                                                },
                                                            )),
                                                    ),
                                                )
                                            }),
                                    )
                                    .when(many, |this| {
                                        this.child(
                                            Button::new("art-next")
                                                .ghost()
                                                .label("›")
                                                .disabled(art_index + 1 >= self.art_list.len())
                                                .on_click(cx.listener(|this, _, _, cx| {
                                                    this.art_index += 1;
                                                    cx.notify();
                                                })),
                                        )
                                    }),
                            )
                            .child(
                                v_flex()
                                    .gap_2()
                                    .child(
                                        Button::new("art-add")
                                            .small()
                                            .icon(Icon::new(IconName::Upload))
                                            .label("Add image")
                                            .on_click(cx.listener(|this, _, window, cx| {
                                                this.pick_artwork(window, cx)
                                            })),
                                    )
                                    .when_some(
                                        album_parent.filter(|_| self.art_list.is_empty()),
                                        |this, album_id| {
                                            this.child(
                                                Button::new("art-album")
                                                    .small()
                                                    .icon(Icon::new(IconName::DiscAlbum))
                                                    .label("Use album artwork")
                                                    .loading(self.grabbing_art)
                                                    .on_click(cx.listener(
                                                        move |this, _, _, cx| {
                                                            this.grab_album_art(
                                                                album_id.clone(),
                                                                cx,
                                                            )
                                                        },
                                                    )),
                                            )
                                        },
                                    )
                                    .when_some(youtube_id, |this, video_id| {
                                        this.child(
                                            Button::new("art-youtube")
                                                .small()
                                                .icon(Icon::new(IconName::Film))
                                                .label("Get thumbnail from YouTube")
                                                .loading(self.grabbing_thumbnail)
                                                .on_click(cx.listener(move |this, _, _, cx| {
                                                    this.grab_youtube_thumbnail(
                                                        video_id.clone(),
                                                        cx,
                                                    )
                                                })),
                                        )
                                    })
                                    .when_some(find_art, |this, album| {
                                        this.child(
                                            Button::new("art-find")
                                                .small()
                                                .icon(Icon::new(IconName::Search))
                                                .label("Find artwork online")
                                                .on_click(cx.listener(
                                                    move |this, _, window, cx| {
                                                        let view = cx.entity().downgrade();

                                                        artwork_search::open(
                                                            &this.store,
                                                            album.clone(),
                                                            artist.clone(),
                                                            move |file, cx| {
                                                                view.update(cx, |this, cx| {
                                                                    this.upload_artwork(
                                                                        vec![file],
                                                                        true,
                                                                        cx,
                                                                    )
                                                                })
                                                                .ok();
                                                            },
                                                            window,
                                                            cx,
                                                        );
                                                    },
                                                )),
                                        )
                                    }),
                            ),
                    )
                    .when(media.media_type == media_type::VIDEO_TRACK, |this| {
                        let lang = self.subtitle_lang.read(cx).value().to_string();
                        let current = media.meta_str("subtitle");

                        this.child(rule())
                            .child(caption("Subtitle"))
                            .child(div().text_color(colors.text).child(if current.is_empty() {
                                "No subtitle".to_string()
                            } else {
                                current.rsplit('/').next().unwrap_or("").to_string()
                            }))
                            .child(
                                h_flex()
                                    .gap_2()
                                    .items_end()
                                    .child(
                                        v_flex()
                                            .w(px(96.))
                                            .gap_1()
                                            .child(
                                                div()
                                                    .text_xs()
                                                    .text_color(colors.text_muted)
                                                    .child("Language"),
                                            )
                                            .child(Input::new(&self.subtitle_lang)),
                                    )
                                    .child(
                                        div()
                                            .flex_1()
                                            .truncate()
                                            .text_xs()
                                            .text_color(colors.text_muted)
                                            .child(subtitle_file_name(&media.name, &lang)),
                                    )
                                    .child(
                                        icon_button("subtitle-upload", IconName::Captions)
                                            .tooltip("Upload a .vtt file")
                                            .on_click(cx.listener(|this, _, window, cx| {
                                                this.upload_subtitle(window, cx)
                                            })),
                                    ),
                            )
                            .child(div().pt_2().child(generator))
                    })
                    .child(rule())
                    .child(
                        h_flex()
                            .gap_2()
                            .items_center()
                            .child(caption("Metadata"))
                            .child(div().w(px(200.)).child(Input::new(&self.new_field)))
                            .child(div().w(px(110.)).child(self.new_field_type.element()))
                            .child(icon_button("add-field", IconName::Plus).on_click(
                                cx.listener(|this, _, window, cx| this.add_field(window, cx)),
                            )),
                    )
                    .child(v_flex().gap_3().py_2().children(rows)),
            )
            .child(
                h_flex()
                    .justify_end()
                    .gap_2()
                    .pt_2()
                    .when(self.store.read(cx).users_fetching, |this| {
                        this.child(Spinner::new())
                    })
                    .child(
                        Button::new("edit-close")
                            .label("Close")
                            .on_click(|_, window, cx| window.close_dialog(cx)),
                    )
                    .child(
                        Button::new("edit-update")
                            .primary()
                            .label("Update")
                            .on_click(cx.listener(|this, _, _, cx| this.submit(cx))),
                    ),
            )
    }
}
