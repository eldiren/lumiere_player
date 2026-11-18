//! Subtitle generation jobs, run one at a time in the background and listed in the
//! notifications drawer next to uploads and downloads. They belong to the store rather than
//! the edit dialog, so closing the dialog doesn't stop them. The work itself is in
//! `crate::transcribe`.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use gpui_kit::{AppContext as _, Context};

use super::{Store, ToastKind};
use crate::model::Media;
use crate::transcribe::{self, Event, Failure, Stage};
use crate::util::new_id;
use crate::ytdlp::{YtDlp, media_tool};

#[derive(Clone, Debug, PartialEq)]
pub enum TranscriptionState {
    Queued,
    Running(Stage),
    /// The subtitle was written and handed to the upload queue.
    Done,
    Failed(String),
    Cancelled,
}

impl TranscriptionState {
    /// Waiting or running, so it can still be cancelled.
    pub fn is_pending(&self) -> bool {
        matches!(self, Self::Queued | Self::Running(_))
    }

    /// What to show for it, and the fraction done when there is one to show.
    pub fn describe(&self) -> (String, Option<f32>) {
        match self {
            Self::Queued => ("Waiting…".to_string(), None),
            Self::Running(Stage::Model(f)) => (
                format!("Downloading the model… {}%", (f * 100.).round()),
                Some(*f),
            ),
            Self::Running(Stage::Audio) => ("Reading the audio…".to_string(), None),
            Self::Running(Stage::Transcribing(f)) => {
                (format!("Transcribing… {}%", (f * 100.).round()), Some(*f))
            }
            Self::Done => ("Completed".to_string(), None),
            Self::Failed(err) => (err.clone(), None),
            Self::Cancelled => ("Cancelled".to_string(), None),
        }
    }
}

#[derive(Clone)]
pub struct Transcription {
    pub id: String,
    /// The item as it was when queued; its latest copy is looked up when the job starts.
    pub media: Media,
    /// The language asked for ("auto" detects it).
    pub lang: String,
    pub model: String,
    pub state: TranscriptionState,
    cancel: Arc<AtomicBool>,
}

impl Store {
    /// Queue subtitle generation for each of `media`, in `lang` with the Whisper model
    /// `model`. Each item gets its own subtitle once its job finishes.
    pub fn queue_transcriptions(
        &mut self,
        media: Vec<Media>,
        lang: &str,
        model: &str,
        cx: &mut Context<Self>,
    ) {
        let Some(lang) = transcribe::whisper_lang(lang) else {
            self.toast(
                ToastKind::Error,
                format!(
                    "Whisper doesn't know the language \"{}\"; use a code like \"en\" or \"auto\"",
                    lang.trim()
                ),
                cx,
            );
            return;
        };

        let mut queued = 0;

        for media in media {
            // One pending job per item is enough.
            if self
                .transcriptions
                .iter()
                .any(|t| t.media.id == media.id && t.state.is_pending())
            {
                continue;
            }

            self.transcriptions.push(Transcription {
                id: new_id(),
                media,
                lang: lang.clone(),
                model: model.to_string(),
                state: TranscriptionState::Queued,
                cancel: Arc::new(AtomicBool::new(false)),
            });
            queued += 1;
        }

        if queued > 0 {
            self.toast(
                ToastKind::Success,
                "Subtitle generation queued. Follow it in Notifications",
                cx,
            );
        } else {
            self.toast(
                ToastKind::Error,
                "Subtitles are already being generated for this item",
                cx,
            );
        }

        self.pump_transcriptions(cx);
    }

    pub fn cancel_transcription(&mut self, id: &str, cx: &mut Context<Self>) {
        if let Some(job) = self.transcriptions.iter_mut().find(|t| t.id == id) {
            match job.state {
                TranscriptionState::Queued => job.state = TranscriptionState::Cancelled,
                // The running job notices the flag and finishes as cancelled.
                TranscriptionState::Running(_) => job.cancel.store(true, Ordering::Relaxed),
                _ => {}
            }
        }

        cx.notify();
    }

    pub fn retry_transcription(&mut self, id: &str, cx: &mut Context<Self>) {
        if let Some(job) = self.transcriptions.iter_mut().find(|t| t.id == id)
            && matches!(
                job.state,
                TranscriptionState::Failed(_) | TranscriptionState::Cancelled
            )
        {
            job.cancel = Arc::new(AtomicBool::new(false));
            job.state = TranscriptionState::Queued;
        }

        self.pump_transcriptions(cx);
    }

    /// Drop a finished job from the list. A running one has to be cancelled first.
    pub fn remove_transcription(&mut self, id: &str, cx: &mut Context<Self>) {
        self.transcriptions
            .retain(|t| t.id != id || matches!(t.state, TranscriptionState::Running(_)));
        cx.notify();
    }

    fn fail_transcription(&mut self, id: &str, err: String, cx: &mut Context<Self>) {
        if let Some(job) = self.transcriptions.iter_mut().find(|t| t.id == id) {
            job.state = TranscriptionState::Failed(err.clone());
        }

        let name = self.transcription_name(id);
        self.toast(
            ToastKind::Error,
            format!("Could not generate subtitles for {name}: {err}"),
            cx,
        );
    }

    fn transcription_name(&self, id: &str) -> String {
        self.transcriptions
            .iter()
            .find(|t| t.id == id)
            .map(|t| t.media.name.clone())
            .unwrap_or_default()
    }

    /// Start the next waiting job unless one is already running. Whisper takes the whole
    /// machine, so jobs never run side by side.
    fn pump_transcriptions(&mut self, cx: &mut Context<Self>) {
        cx.notify();

        if self.active_transcription.is_some() {
            return;
        }

        let Some(job) = self
            .transcriptions
            .iter()
            .find(|t| t.state == TranscriptionState::Queued)
            .cloned()
        else {
            return;
        };

        let Some(ffmpeg) = media_tool("ffmpeg") else {
            // yt-dlp's setup fetches ffmpeg when the system has none; nudge it along. Not
            // from inside this update: the installer reports back through the store.
            cx.defer(|cx| {
                if cx.try_global::<YtDlp>().is_some() {
                    YtDlp::install_ffmpeg(cx);
                }
            });
            self.fail_transcription(
                &job.id,
                "ffmpeg is needed to read the audio. It is being downloaded; retry once it's installed".to_string(),
                cx,
            );
            return self.pump_transcriptions(cx);
        };

        let media = self
            .db
            .get(&job.media.id)
            .cloned()
            .unwrap_or_else(|| job.media.clone());
        let (source, _) = self.media_source(&media, cx);

        if source.is_empty() {
            self.fail_transcription(&job.id, "the item has no media".to_string(), cx);
            return self.pump_transcriptions(cx);
        }

        let needs_model = !transcribe::model_downloaded(&job.model);
        let model_label = transcribe::model_label(&job.model);

        if needs_model {
            let size = transcribe::MODELS
                .iter()
                .find(|m| m.id == job.model)
                .map(|m| m.size_mb)
                .unwrap_or(0);
            self.toast(
                ToastKind::Success,
                format!(
                    "Downloading {model_label} ({size} MB) for subtitle generation. It's only needed once"
                ),
                cx,
            );
        }

        let id = job.id.clone();
        self.active_transcription = Some(id.clone());
        if let Some(entry) = self.transcriptions.iter_mut().find(|t| t.id == id) {
            entry.state = TranscriptionState::Running(if needs_model {
                Stage::Model(0.)
            } else {
                Stage::Audio
            });
        }

        let (events, updates) = async_channel::unbounded::<Event>();
        let cancel = job.cancel.clone();
        let name = media.name.clone();
        let lang = job.lang.clone();
        let model = job.model.clone();

        let work = cx.background_spawn(async move {
            let result = transcribe::run(
                &ffmpeg,
                &source,
                &name,
                &lang,
                &model,
                &cancel,
                events.clone(),
            );

            // Close the channel by hand: whisper-rs leaks the progress callback, and the
            // sender inside it, so it would never close on its own and the loop below
            // would wait forever with the job stuck at 100%.
            events.close();
            result
        });

        cx.spawn(async move |this, cx| {
            while let Ok(event) = updates.recv().await {
                let id = id.clone();
                let alive = this.update(cx, |this, cx| match event {
                    Event::Stage(stage) => {
                        if let Some(job) = this.transcriptions.iter_mut().find(|t| t.id == id) {
                            job.state = TranscriptionState::Running(stage);
                        }
                        cx.notify();
                    }
                    Event::ModelReady => {
                        this.toast(ToastKind::Success, format!("{model_label} downloaded"), cx)
                    }
                });

                if alive.is_err() {
                    return;
                }
            }

            let result = work.await;

            this.update(cx, |this, cx| {
                this.active_transcription = None;
                let media_id = media.id.clone();

                match result {
                    Ok((file, name)) => {
                        if let Some(job) = this.transcriptions.iter_mut().find(|t| t.id == id) {
                            job.state = TranscriptionState::Done;
                        }
                        this.toast(
                            ToastKind::Success,
                            format!("Subtitles generated for {}", media.name),
                            cx,
                        );
                        this.upload_subtitle(file, name, vec![media_id], cx);
                    }
                    Err(Failure::Cancelled) => {
                        if let Some(job) = this.transcriptions.iter_mut().find(|t| t.id == id) {
                            job.state = TranscriptionState::Cancelled;
                        }
                    }
                    Err(Failure::Error(err)) => this.fail_transcription(&id, err, cx),
                }

                this.pump_transcriptions(cx);
            })
            .ok();
        })
        .detach();
    }
}
