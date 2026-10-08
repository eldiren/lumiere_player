//! "Sync Media to DB" (`AppSyncDBDialog.svelte`): index files that already sit in the local
//! media directory so the server knows about them.

use gpui_kit::component::button::{Button, ButtonVariants as _};
use gpui_kit::component::checkbox::Checkbox;
use gpui_kit::component::input::InputState;
use gpui_kit::component::progress::Progress;
use gpui_kit::component::{WindowExt as _, h_flex, v_flex};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    App, AppContext as _, Context, Entity, IntoElement, ParentElement as _, Render, Styled as _,
    Window, div, px,
};
use serde_json::{Value, json};

use crate::local_media::{SyncOptions, build_media_inputs};
use crate::store::{Store, ToastKind};
use crate::ui::{field, palette};
use crate::util::plural;

pub fn open(
    store: &Entity<Store>,
    process_path: String,
    files: Vec<String>,
    window: &mut Window,
    cx: &mut App,
) {
    let view = cx.new(|cx| SyncDialog::new(store.clone(), process_path, files, window, cx));

    window.open_dialog(cx, move |dialog, _, _| {
        dialog.title("Sync DB").w(px(460.)).child(view.clone())
    });
}

pub struct SyncDialog {
    store: Entity<Store>,
    process_path: Entity<InputState>,
    artist: Entity<InputState>,
    year: Entity<InputState>,
    files: Vec<String>,
    raw: bool,
    test_run: bool,
    processing: bool,
    progress: f32,
    current_file: String,
}

impl SyncDialog {
    fn new(
        store: Entity<Store>,
        process_path: String,
        files: Vec<String>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Self {
        Self {
            store,
            process_path: cx.new(|cx| InputState::new(window, cx).default_value(process_path)),
            artist: cx.new(|cx| InputState::new(window, cx)),
            year: cx.new(|cx| InputState::new(window, cx)),
            files,
            raw: false,
            test_run: false,
            processing: false,
            progress: 0.,
            current_file: String::new(),
        }
    }

    fn process(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.processing {
            return;
        }

        let artist = self.artist.read(cx).value().trim().to_string();
        let year = self.year.read(cx).value().trim().parse::<u32>().ok();

        let options = SyncOptions {
            process_path: self.process_path.read(cx).value().to_string(),
            files: self.files.clone(),
            raw: self.raw,
            artist: (!self.raw && !artist.is_empty()).then_some(artist),
            year: year.filter(|_| !self.raw),
            local_root: self.store.read(cx).settings.media_dir.clone(),
        };

        let test_run = self.test_run;
        self.processing = true;
        self.progress = 0.;
        cx.notify();

        let (report, updates) = async_channel::unbounded::<(f32, String)>();

        let job = cx.background_spawn(async move {
            build_media_inputs(&options, |fraction, file| {
                let _ = report.try_send((fraction, file.to_string()));
            })
        });

        cx.spawn_in(window, async move |this, cx| {
            while let Ok((fraction, file)) = updates.recv().await {
                this.update(cx, |this, cx| {
                    this.progress = fraction;
                    this.current_file = file;
                    cx.notify();
                })
                .ok();
            }

            let media = job.await;
            let count = media.len();

            this.update_in(cx, |this, window, cx| {
                this.processing = false;
                this.progress = 0.;
                cx.notify();

                let window_handle = window.window_handle();

                this.store.update(cx, |store, cx| {
                    store.add_media(
                        Value::Array(media),
                        test_run,
                        cx,
                        move |store, added, cx| {
                            let Some(added) = added else { return };

                            // A test run changes nothing on the server; offer what it would
                            // have added as a JSON file instead.
                            if test_run {
                                save_test_run(json!(added), window_handle, cx);
                            }

                            store.toast(
                                ToastKind::Success,
                                format!("Synced {count} file{} to DB", plural(count)),
                                cx,
                            );
                        },
                    );
                });
            })
            .ok();
        })
        .detach();
    }
}

fn save_test_run(result: Value, window: gpui_kit::AnyWindowHandle, cx: &mut App) {
    let directory = dirs::download_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_default();
    let target = cx.prompt_for_new_path(&directory, Some("test-run.json"));
    let _ = window;

    cx.spawn(async move |_| {
        if let Ok(Ok(Some(path))) = target.await
            && let Ok(bytes) = serde_json::to_vec_pretty(&result)
        {
            let _ = std::fs::write(path, bytes);
        }
    })
    .detach();
}

impl Render for SyncDialog {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let colors = palette(cx);

        v_flex()
            .gap_3()
            .when(self.processing, |this| {
                this.child(
                    v_flex()
                        .gap_1()
                        .child(
                            div()
                                .truncate()
                                .text_color(colors.text)
                                .child(format!("File: {}", self.current_file)),
                        )
                        .child(Progress::new("sync-progress").value(self.progress * 100.)),
                )
            })
            .child(field("Sync Directory", &self.process_path, None, cx))
            .child(
                div()
                    .text_color(colors.text)
                    .child(format!("Number of files: {}", self.files.len())),
            )
            .child(
                h_flex()
                    .gap_4()
                    .child(
                        Checkbox::new("sync-raw")
                            .label("Raw Process")
                            .checked(self.raw)
                            .on_change(cx.listener(|this, checked: &bool, _, cx| {
                                this.raw = *checked;
                                cx.notify();
                            })),
                    )
                    .child(
                        Checkbox::new("sync-test")
                            .label("Test Run")
                            .checked(self.test_run)
                            .on_change(cx.listener(|this, checked: &bool, _, cx| {
                                this.test_run = *checked;
                                cx.notify();
                            })),
                    ),
            )
            .child(field("Artist", &self.artist, None, cx))
            .child(field("Year", &self.year, None, cx))
            .child(
                h_flex()
                    .justify_end()
                    .gap_2()
                    .child(
                        Button::new("sync-close")
                            .label("Close")
                            .on_click(|_, window, cx| window.close_dialog(cx)),
                    )
                    .child(
                        Button::new("sync-process")
                            .primary()
                            .label("Process")
                            .loading(self.processing)
                            .on_click(cx.listener(|this, _, window, cx| this.process(window, cx))),
                    ),
            )
    }
}
