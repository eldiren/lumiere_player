//! Local subtitle generation: Whisper (whisper.cpp, through whisper-rs) transcribes an item's
//! audio on this machine, and the result is uploaded as the item's WebVTT subtitle.
//!
//! No model ships with the app. The one the user picks is fetched from Hugging Face into
//! the data folder the first time it is needed, and reused from then on. ffmpeg (the same
//! copy yt-dlp uses) decodes the audio, from the downloaded file when there is one and
//! otherwise straight from the stream.
//!
//! The queue of jobs lives in the store (`store/transcriptions.rs`) and is shown in the
//! notifications drawer, so a job keeps going after the edit dialog is closed.

use std::fmt::Write as _;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

use crate::settings::{cache_dir, data_dir};
use crate::util::subtitle_file_name;
use crate::ytdlp::download_binary;

const MODEL_DOWNLOAD: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main";

// Whisper wants 16 kHz mono.
const SAMPLE_RATE: usize = 16_000;

// Roughly two subtitle lines; segments are split on word boundaries to stay under it.
const MAX_CUE_CHARS: i32 = 84;

pub struct WhisperModel {
    pub id: &'static str,
    pub label: &'static str,
    pub size_mb: u32,
}

/// Smallest first. All are multilingual.
pub const MODELS: [WhisperModel; 3] = [
    WhisperModel {
        id: "base",
        label: "Whisper Base (fastest)",
        size_mb: 142,
    },
    WhisperModel {
        id: "small",
        label: "Whisper Small",
        size_mb: 466,
    },
    WhisperModel {
        id: "large-v3-turbo-q5_0",
        label: "Whisper Large v3 Turbo (best)",
        size_mb: 547,
    },
];

fn model_info(id: &str) -> &'static WhisperModel {
    MODELS.iter().find(|m| m.id == id).unwrap_or(&MODELS[1])
}

fn model_path(id: &str) -> PathBuf {
    data_dir().join("models").join(format!("ggml-{id}.bin"))
}

pub fn model_downloaded(id: &str) -> bool {
    model_path(id).is_file()
}

/// The model to offer first: the best one already on disk, else the best one this machine
/// runs comfortably (Apple GPUs handle the large model; elsewhere it runs on the CPU).
pub fn default_model() -> &'static str {
    MODELS
        .iter()
        .rev()
        .find(|m| model_downloaded(m.id))
        .map(|m| m.id)
        .unwrap_or(if cfg!(target_os = "macos") {
            "large-v3-turbo-q5_0"
        } else {
            "small"
        })
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Stage {
    /// Fetching the model, with the fraction done.
    Model(f32),
    Audio,
    /// Running the model, with the fraction done.
    Transcribing(f32),
}

/// Progress reported from the background run.
pub enum Event {
    Stage(Stage),
    /// The model finished downloading.
    ModelReady,
}

pub enum Failure {
    Cancelled,
    Error(String),
}

impl From<String> for Failure {
    fn from(err: String) -> Self {
        Failure::Error(err)
    }
}

/// Called once at startup: whisper.cpp logs every layer it loads to stderr otherwise.
pub fn init() {
    whisper_rs::install_logging_hooks();
}

/// Whisper knows languages by their bare code ("en-US" is "en"); `None` when it doesn't
/// know the language at all. "auto" asks it to detect the language.
pub fn whisper_lang(lang: &str) -> Option<String> {
    let lang = lang.trim().to_lowercase();
    let lang = lang.split(['-', '_']).next().unwrap_or("").to_string();

    match lang.as_str() {
        "" | "auto" => Some("auto".to_string()),
        _ => whisper_rs::get_lang_id(&lang).is_some().then_some(lang),
    }
}

pub fn model_label(id: &str) -> &'static str {
    model_info(id).label
}

/// The whole job, run off the main thread: fetch the model if needed, decode the audio,
/// transcribe it and write the WebVTT file. Returns the file and its bucket name
/// (`<name>_<lang>.vtt`, with the detected language when `lang` is "auto").
pub fn run(
    ffmpeg: &Path,
    source: &str,
    media_name: &str,
    lang: &str,
    model_id: &str,
    cancel: &Arc<AtomicBool>,
    events: async_channel::Sender<Event>,
) -> Result<(PathBuf, String), Failure> {
    let model = model_info(model_id);
    let model_file = model_path(model.id);

    if !model_file.is_file() {
        let progress = events.clone();
        download_binary(
            &format!("{MODEL_DOWNLOAD}/ggml-{}.bin", model.id),
            &model_file,
            false,
            |fraction| {
                let _ = progress.try_send(Event::Stage(Stage::Model(fraction)));
            },
        )
        .map_err(|err| format!("could not download {}: {err}", model.label))?;
        let _ = events.try_send(Event::ModelReady);
    }

    if cancel.load(Ordering::Relaxed) {
        return Err(Failure::Cancelled);
    }

    let _ = events.try_send(Event::Stage(Stage::Audio));
    let audio = decode_audio(ffmpeg, source, cancel)?;

    let _ = events.try_send(Event::Stage(Stage::Transcribing(0.)));
    let (cues, lang) = transcribe(&model_file, &audio, lang, cancel, events)?;
    drop(audio);

    if cues.is_empty() {
        return Err(Failure::Error("no speech was found".to_string()));
    }

    let name = subtitle_file_name(media_name, &lang);
    let dir = cache_dir().join("subtitles");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(&name);
    fs::write(&file, to_vtt(&cues)).map_err(|e| e.to_string())?;

    Ok((file, name))
}

// The whole soundtrack as 16 kHz mono floats. An hour is about 230 MB.
fn decode_audio(ffmpeg: &Path, source: &str, cancel: &AtomicBool) -> Result<Vec<f32>, Failure> {
    let mut command = Command::new(ffmpeg);
    command
        .args(["-nostdin", "-hide_banner", "-loglevel", "error", "-i"])
        .arg(source)
        .args(["-vn", "-sn", "-dn", "-ac", "1", "-ar"])
        .arg(SAMPLE_RATE.to_string())
        .args(["-f", "s16le", "-"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // CREATE_NO_WINDOW: no console flashing up behind the app.
        command.creation_flags(0x0800_0000);
    }

    let mut child = command
        .spawn()
        .map_err(|e| format!("could not run ffmpeg: {e}"))?;

    // Drained on its own thread so a chatty ffmpeg can't block on a full pipe.
    let mut stderr = child.stderr.take().expect("stderr is piped");
    let errors = std::thread::spawn(move || {
        let mut text = String::new();
        let _ = stderr.read_to_string(&mut text);
        text
    });

    let mut stdout = child.stdout.take().expect("stdout is piped");
    let mut bytes = Vec::new();
    let mut chunk = vec![0u8; 1 << 16];

    loop {
        if cancel.load(Ordering::Relaxed) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(Failure::Cancelled);
        }

        match stdout.read(&mut chunk) {
            Ok(0) => break,
            Ok(read) => bytes.extend_from_slice(&chunk[..read]),
            Err(err) if err.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(err) => return Err(Failure::Error(format!("reading the audio failed: {err}"))),
        }
    }

    let status = child.wait().map_err(|e| e.to_string())?;
    let errors = errors.join().unwrap_or_default();

    if !status.success() {
        let detail = errors.lines().last().unwrap_or("ffmpeg failed").trim();
        return Err(Failure::Error(format!(
            "could not read the audio: {detail}"
        )));
    }

    if bytes.len() < SAMPLE_RATE * 2 {
        return Err(Failure::Error("the item has no audio".to_string()));
    }

    Ok(bytes
        .as_chunks::<2>()
        .0
        .iter()
        .map(|pair| i16::from_le_bytes(*pair) as f32 / 32768.)
        .collect())
}

struct Cue {
    /// In whisper's centiseconds.
    start: i64,
    end: i64,
    text: String,
}

// Returns the cues and the language they are in (the detected one for "auto").
fn transcribe(
    model: &Path,
    audio: &[f32],
    lang: &str,
    cancel: &Arc<AtomicBool>,
    events: async_channel::Sender<Event>,
) -> Result<(Vec<Cue>, String), Failure> {
    let context = WhisperContext::new_with_params(model, WhisperContextParameters::default())
        .map_err(|e| {
            // A truncated or corrupt download: drop it so the next attempt fetches it again.
            let _ = fs::remove_file(model);
            format!("could not load the model ({e}); it will be downloaded again next time")
        })?;
    let mut state = context.create_state().map_err(|e| e.to_string())?;

    let threads = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4)
        .clamp(1, 8) as i32;

    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    params.set_n_threads(threads);
    params.set_language(Some(lang));
    params.set_translate(false);
    params.set_print_special(false);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);
    // Short, word-aligned segments read as subtitles; whisper's own run up to 30 seconds.
    params.set_token_timestamps(true);
    params.set_split_on_word(true);
    params.set_max_len(MAX_CUE_CHARS);

    params.set_progress_callback_safe(move |percent: i32| {
        let _ = events.try_send(Event::Stage(Stage::Transcribing(
            percent.clamp(0, 100) as f32 / 100.,
        )));
    });

    // whisper-rs 0.16's `set_abort_callback_safe` calls its closure through the wrong type
    // (it boxes it as `dyn FnMut` but reads it back as the concrete closure), which returns
    // garbage and aborts the run. The flag is handed to whisper.cpp directly instead.
    unsafe extern "C" fn should_abort(flag: *mut std::ffi::c_void) -> bool {
        // SAFETY: `flag` is the `AtomicBool` below, which outlives `full`.
        unsafe { (*(flag as *const AtomicBool)).load(Ordering::Relaxed) }
    }

    // SAFETY: `cancel` is borrowed for this whole function, so the pointer stays valid for
    // as long as `state.full` can call back.
    unsafe {
        params.set_abort_callback(Some(should_abort));
        params.set_abort_callback_user_data(Arc::as_ptr(cancel) as *mut std::ffi::c_void);
    }

    let result = state.full(params, audio);

    if cancel.load(Ordering::Relaxed) {
        return Err(Failure::Cancelled);
    }

    result.map_err(|e| format!("transcription failed: {e}"))?;

    let lang = if lang == "auto" {
        whisper_rs::get_lang_str(state.full_lang_id_from_state())
            .unwrap_or(crate::util::SUBTITLE_FALLBACK_LANG)
            .to_string()
    } else {
        lang.to_string()
    };

    let cues = state
        .as_iter()
        .filter_map(|segment| {
            let text = segment.to_str_lossy().ok()?.trim().to_string();

            // Silence comes back as a marker rather than nothing.
            if text.is_empty() || text == "[BLANK_AUDIO]" {
                return None;
            }

            Some(Cue {
                start: segment.start_timestamp(),
                end: segment.end_timestamp(),
                text,
            })
        })
        .collect();

    Ok((cues, lang))
}

fn vtt_time(centis: i64) -> String {
    let ms = centis.max(0) * 10;
    format!(
        "{:02}:{:02}:{:02}.{:03}",
        ms / 3_600_000,
        ms / 60_000 % 60,
        ms / 1000 % 60,
        ms % 1000
    )
}

fn to_vtt(cues: &[Cue]) -> String {
    let mut out = String::from("WEBVTT\n");

    for cue in cues {
        // A cue has to last; a zero-length one would never show.
        let end = cue.end.max(cue.start + 50);
        let text = cue
            .text
            .replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;");

        let _ = write!(
            out,
            "\n{} --> {}\n{}\n",
            vtt_time(cue.start),
            vtt_time(end),
            text
        );
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_vtt() {
        let cues = vec![Cue {
            start: 6123,
            end: 6250,
            text: "Tom & Jerry <3".to_string(),
        }];

        assert_eq!(
            to_vtt(&cues),
            "WEBVTT\n\n00:01:01.230 --> 00:01:02.500\nTom &amp; Jerry &lt;3\n"
        );
    }
}
