//! yt-dlp integration — the port of `frontend/electron/ytdlp.ts`.
//!
//! yt-dlp is not bundled with the app: it is fetched from GitHub on first launch into the
//! data folder, where it can be replaced in place when a new release comes out. YouTube
//! breaks old versions often, so staying current matters more than pinning.

use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use gpui_kit::{App, AppContext as _, AsyncApp, Entity, Global};
use serde_json::{Value, json};

use crate::local_media::audio_properties;
use crate::model::media_type;
use crate::settings::{Proxies, data_dir};
use crate::store::{Store, ToastKind};
use crate::util::{content_type_for, now_iso};

const RELEASES_API: &str = "https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest";
const RELEASE_DOWNLOAD: &str = "https://github.com/yt-dlp/yt-dlp/releases/latest/download";

// ffmpeg (plus ffprobe) is only fetched when the system doesn't already have it. These are
// static, gzipped builds; the release is pinned since merging and converting don't need the
// newest ffmpeg, and a moving "latest" could change asset names under us.
const FFMPEG_DOWNLOAD: &str =
    "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1";

#[derive(Clone, Debug, Default)]
pub struct YtDlpStatus {
    /// "missing" | "installing" | "ready" | "error"
    pub state: String,
    pub version: String,
    pub latest: String,
    pub update_available: bool,
    pub progress: f32,
    pub error: String,
    /// ffmpeg is usable (found on the system or downloaded).
    pub ffmpeg: bool,
    pub ffmpeg_state: String,
    /// "system" | "managed" | ""
    pub ffmpeg_source: String,
    pub ffmpeg_progress: f32,
    pub ffmpeg_error: String,
    /// The JavaScript runtime handed to yt-dlp, e.g. "node:/usr/local/bin/node".
    pub js_runtime: String,
}

#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct FormatOptions {
    /// "video" | "audio"
    pub mode: String,
    pub container: String,
    pub quality: String,
    #[serde(rename = "videoCodec")]
    pub video_codec: String,
    #[serde(rename = "audioCodec")]
    pub audio_codec: String,
}

#[derive(Clone, Debug, Default)]
pub struct ProbeEntry {
    pub url: String,
    pub title: String,
    pub duration: f64,
    pub thumbnail: String,
}

#[derive(Clone, Debug, Default)]
pub struct ProbeResult {
    pub is_playlist: bool,
    pub url: String,
    pub id: String,
    pub title: String,
    pub uploader: String,
    pub duration: f64,
    pub view_count: u64,
    pub thumbnail: String,
    pub entries: Vec<ProbeEntry>,
}

#[derive(Clone, Debug)]
pub struct PlaylistRef {
    pub id: String,
    pub title: String,
    pub index: usize,
    pub count: usize,
}

#[derive(Clone, Debug)]
pub struct DownloadJob {
    pub job_id: String,
    pub url: String,
    pub folder: String,
    pub file_name: String,
    pub options: FormatOptions,
    pub playlist: Option<PlaylistRef>,
    /// Proxies to download through, captured when the job was queued.
    pub proxy: Option<Proxies>,
}

pub struct YtDlp {
    status: YtDlpStatus,
    // The directory handed to yt-dlp's --ffmpeg-location; it finds ffprobe alongside.
    ffmpeg_dir: Option<PathBuf>,
    store: Entity<Store>,
    installing: bool,
    installing_ffmpeg: bool,
}

impl Global for YtDlp {}

fn exe_name(name: &str) -> String {
    if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_string()
    }
}

fn bin_dir() -> PathBuf {
    data_dir().join("bin")
}

fn bin_path() -> PathBuf {
    bin_dir().join(exe_name("yt-dlp"))
}

fn release_asset() -> &'static str {
    let arm = cfg!(target_arch = "aarch64");

    if cfg!(target_os = "macos") {
        "yt-dlp_macos"
    } else if cfg!(windows) {
        if arm {
            "yt-dlp_arm64.exe"
        } else {
            "yt-dlp.exe"
        }
    } else if arm {
        "yt-dlp_linux_aarch64"
    } else {
        "yt-dlp_linux"
    }
}

fn ffmpeg_platform() -> String {
    let os = if cfg!(target_os = "macos") {
        "darwin"
    } else if cfg!(windows) {
        "win32"
    } else {
        "linux"
    };

    let arch = if cfg!(windows) || cfg!(target_arch = "x86_64") {
        "x64"
    } else {
        "arm64"
    };

    format!("{os}-{arch}")
}

// Apps launched from the Finder/desktop don't inherit the shell PATH, so the usual
// package-manager locations are searched as well.
fn search_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|path| std::env::split_paths(&path).collect())
        .unwrap_or_default();

    dirs.extend(
        [
            "/opt/homebrew/bin",
            "/usr/local/bin",
            "/usr/bin",
            "/opt/local/bin",
            "/snap/bin",
        ]
        .map(PathBuf::from),
    );

    if let Some(home) = dirs::home_dir() {
        dirs.push(home.join(".deno/bin"));
        dirs.push(home.join(".bun/bin"));

        // nvm keeps each Node version in its own directory; take the newest. Where nvm
        // itself lives depends on how it was installed.
        let nvm_roots = std::env::var_os("NVM_DIR")
            .map(PathBuf::from)
            .into_iter()
            .chain([home.join(".nvm"), home.join(".config/nvm")]);

        for root in nvm_roots {
            if let Ok(versions) = fs::read_dir(root.join("versions/node")) {
                let mut versions: Vec<PathBuf> = versions.flatten().map(|e| e.path()).collect();
                versions.sort();
                dirs.extend(versions.into_iter().rev().map(|v| v.join("bin")));
            }
        }
    }

    dirs
}

// ffmpeg is needed to merge separate video/audio streams and to convert audio; without it
// only single-file formats work. An ffmpeg already on the system is used as is.
fn find_system_ffmpeg() -> Option<PathBuf> {
    let managed = bin_dir();

    search_dirs()
        .into_iter()
        .find(|dir| *dir != managed && dir.join(exe_name("ffmpeg")).is_file())
}

/// Where `ffmpeg` or `ffprobe` can be run from: the system's copy, else the one we downloaded.
/// Playback only runs them on macOS, for what AVFoundation cannot decode.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn media_tool(name: &str) -> Option<PathBuf> {
    let name = exe_name(name);

    search_dirs()
        .into_iter()
        .chain([bin_dir()])
        .map(|dir| dir.join(&name))
        .find(|path| path.is_file())
}

// YouTube requires a JavaScript runtime to solve its player challenges. The Electron build
// lent yt-dlp its own Node; a native app has none, so one already on the machine is used.
fn find_js_runtime() -> String {
    for (name, kind) in [("deno", "deno"), ("node", "node"), ("bun", "bun")] {
        if let Some(dir) = search_dirs()
            .into_iter()
            .find(|dir| dir.join(exe_name(name)).is_file())
        {
            return format!("{kind}:{}", dir.join(exe_name(name)).display());
        }
    }

    String::new()
}

fn runs_ok(exe: &Path) -> bool {
    Command::new(exe)
        .arg("-version")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|status| status.success())
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .user_agent("lumiere-player")
        .build()
}

// Download a binary next to the old one and swap it in, so a failed or interrupted download
// never leaves the app without a working copy. Progress is reported in whole percents.
pub(crate) fn download_binary(
    url: &str,
    target: &Path,
    gzipped: bool,
    mut progress: impl FnMut(f32),
) -> Result<(), String> {
    let temp = target.with_extension("download");

    let result = (|| -> Result<(), String> {
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }

        let response = agent().get(url).call().map_err(|e| e.to_string())?;
        let total = response
            .header("content-length")
            .and_then(|l| l.parse::<u64>().ok())
            .unwrap_or(0);

        struct Counting<R, F> {
            inner: R,
            loaded: u64,
            total: u64,
            reported: f32,
            progress: F,
        }

        impl<R: Read, F: FnMut(f32)> Read for Counting<R, F> {
            fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
                let read = self.inner.read(buf)?;
                self.loaded += read as u64;

                if self.total > 0 {
                    let fraction = self.loaded as f32 / self.total as f32;
                    if fraction - self.reported >= 0.01 {
                        self.reported = fraction;
                        (self.progress)(fraction);
                    }
                }

                Ok(read)
            }
        }

        let counting = Counting {
            inner: response.into_reader(),
            loaded: 0,
            total,
            reported: 0.,
            progress: &mut progress,
        };

        let mut source: Box<dyn Read> = if gzipped {
            Box::new(flate2::read::GzDecoder::new(counting))
        } else {
            Box::new(counting)
        };

        let mut file = fs::File::create(&temp).map_err(|e| e.to_string())?;
        std::io::copy(&mut source, &mut file).map_err(|e| e.to_string())?;
        file.flush().map_err(|e| e.to_string())?;
        drop(file);

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&temp, fs::Permissions::from_mode(0o755))
                .map_err(|e| e.to_string())?;
        }

        fs::rename(&temp, target).map_err(|e| e.to_string())
    })();

    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }

    result
}

/// Everything a yt-dlp invocation needs, snapshotted so it can run off the main thread.
#[derive(Clone)]
pub struct Runner {
    ready: bool,
    has_ffmpeg: bool,
    ffmpeg_dir: Option<PathBuf>,
    js_runtime: String,
}

// Running downloads by job id, so they can be cancelled.
fn jobs() -> &'static Mutex<HashMap<String, u32>> {
    static JOBS: OnceLock<Mutex<HashMap<String, u32>>> = OnceLock::new();
    JOBS.get_or_init(Default::default)
}

pub fn cancel_download(job_id: &str) {
    let Some(pid) = jobs()
        .lock()
        .ok()
        .and_then(|jobs| jobs.get(job_id).copied())
    else {
        return;
    };

    #[cfg(unix)]
    let _ = Command::new("kill").arg(pid.to_string()).status();

    #[cfg(windows)]
    let _ = Command::new("taskkill")
        .args(["/PID", &pid.to_string(), "/T", "/F"])
        .status();
}

fn best_thumbnail(info: &Value) -> String {
    if let Some(thumbnail) = info["thumbnail"].as_str().filter(|t| !t.is_empty()) {
        return thumbnail.to_string();
    }

    info["thumbnails"]
        .as_array()
        .and_then(|thumbs| thumbs.last())
        .and_then(|thumb| thumb["url"].as_str())
        .unwrap_or("")
        .to_string()
}

fn text(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

fn first_text(info: &Value, keys: &[&str]) -> String {
    keys.iter()
        .map(|key| text(&info[*key]))
        .find(|value| !value.is_empty())
        .unwrap_or_default()
}

/// Mirrors `safePathSegment` in the API: stored locations become URLs, so characters with
/// meaning in a URL or a filesystem are dropped. `%` would also be read by yt-dlp as the
/// start of an output template field.
pub fn safe_path_segment(value: &str) -> String {
    let mut cleaned = String::new();
    let mut pending_dash = false;

    for ch in value.chars() {
        match ch {
            '/' | '\\' | ':' => pending_dash = true,
            '?' | '#' | '%' | '*' | '"' | '<' | '>' | '|' => {}
            c if c.is_control() => {}
            c => {
                if pending_dash {
                    while cleaned.ends_with(' ') {
                        cleaned.pop();
                    }
                    cleaned.push('-');
                    pending_dash = false;

                    if c == ' ' {
                        continue;
                    }
                }
                cleaned.push(c);
            }
        }
    }

    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");

    collapsed
        .trim_matches(|c: char| c.is_whitespace() || c == '.')
        .chars()
        .take(150)
        .collect::<String>()
        .trim()
        .to_string()
}

// yt-dlp format selector for the chosen options. H.264/AAC are what YouTube calls
// avc1/mp4a; the fallbacks keep a download working when the exact combination isn't offered
// instead of failing outright.
fn format_args(options: &FormatOptions, has_ffmpeg: bool) -> Vec<String> {
    let args = |items: &[&str]| items.iter().map(|s| s.to_string()).collect::<Vec<_>>();

    if options.mode == "audio" {
        if !has_ffmpeg {
            return args(&["-f", "ba[ext=m4a]/ba/b"]);
        }

        let preference = match options.container.as_str() {
            "m4a" => "ba[ext=m4a]/ba/b",
            "opus" => "ba[acodec=opus]/ba/b",
            _ => "ba/b",
        };

        let mut out = args(&["-f", preference, "-x", "--audio-format", &options.container]);
        out.push("--audio-quality".to_string());

        if options.quality != "best" && matches!(options.container.as_str(), "mp3" | "m4a" | "opus")
        {
            out.push(format!("{}K", options.quality));
        } else {
            out.push("0".to_string());
        }

        return out;
    }

    let height = if options.quality == "best" {
        String::new()
    } else {
        format!("[height<={}]", options.quality)
    };

    // Without ffmpeg separate streams can't be merged, so only pre-muxed files qualify.
    if !has_ffmpeg {
        return args(&[
            "-f",
            &format!("b{height}[ext={}]/b{height}/b", options.container),
        ]);
    }

    let video = match options.video_codec.as_str() {
        "h264" => "[vcodec^=avc1]",
        "h265" => "[vcodec~='^(hevc|hvc1|hev1)']",
        "vp9" => "[vcodec~='^(vp9|vp09)']",
        "av1" => "[vcodec^=av01]",
        _ => "",
    };

    let audio = match options.audio_codec.as_str() {
        "aac" => "[acodec^=mp4a]",
        "opus" => "[acodec=opus]",
        _ => "",
    };

    let selector = [
        format!("bv{height}{video}+ba{audio}"),
        format!("bv{height}{video}+ba"),
        format!("bv{height}+ba"),
        format!("b{height}"),
        "b".to_string(),
    ]
    .join("/");

    args(&["-f", &selector, "--merge-output-format", &options.container])
}

/// yt-dlp's generic extractor option for fetching pages as a browser would; yt-dlp names it
/// in its error when a Cloudflare challenge blocks the plain request.
const IMPERSONATE_ARG: &str = "generic:impersonate";

impl Runner {
    fn base_args(&self) -> Vec<String> {
        let mut args = vec!["--no-update".to_string()];

        if !self.js_runtime.is_empty() {
            args.push("--js-runtimes".to_string());
            args.push(self.js_runtime.clone());
        }

        if let Some(dir) = &self.ffmpeg_dir {
            args.push("--ffmpeg-location".to_string());
            args.push(dir.to_string_lossy().into_owned());
        }

        args
    }

    /// Run yt-dlp to completion. `on_line` sees stdout line by line as it is produced;
    /// `job_id` registers the process so it can be cancelled.
    ///
    /// A site behind a Cloudflare challenge answers yt-dlp's generic extractor with a 403,
    /// and yt-dlp suggests retrying while impersonating a browser; that retry is done here
    /// once, so neither probing nor downloading has to know about it.
    fn run(
        &self,
        args: &[String],
        proxies: Option<&Proxies>,
        job_id: Option<&str>,
        mut on_line: impl FnMut(&str),
    ) -> Result<String, String> {
        match self.run_once(args, proxies, job_id, &mut on_line) {
            Err(err)
                if err.contains(IMPERSONATE_ARG) && !args.iter().any(|a| a == IMPERSONATE_ARG) =>
            {
                let mut retry = vec!["--extractor-args".to_string(), IMPERSONATE_ARG.to_string()];
                retry.extend_from_slice(args);
                self.run_once(&retry, proxies, job_id, &mut on_line)
            }
            result => result,
        }
    }

    fn run_once(
        &self,
        args: &[String],
        proxies: Option<&Proxies>,
        job_id: Option<&str>,
        on_line: &mut impl FnMut(&str),
    ) -> Result<String, String> {
        let mut command = Command::new(bin_path());

        // yt-dlp's `--proxy` takes one proxy for everything; without it, it reads the
        // per-scheme environment variables instead (and `__noproxy__` goes direct). The
        // inherited ones are replaced so the user's shell can't redirect a download.
        if let Some(proxies) = proxies {
            for name in ["ALL_PROXY", "all_proxy", "HTTP_PROXY", "HTTPS_PROXY"] {
                command.env_remove(name);
            }
            command
                .env(
                    "http_proxy",
                    proxies.http.as_deref().unwrap_or("__noproxy__"),
                )
                .env(
                    "https_proxy",
                    proxies.https.as_deref().unwrap_or("__noproxy__"),
                );
        }

        let mut child = command
            .args(self.base_args())
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| e.to_string())?;

        if let Some(job_id) = job_id
            && let Ok(mut jobs) = jobs().lock()
        {
            jobs.insert(job_id.to_string(), child.id());
        }

        let errors = Arc::new(Mutex::new(Vec::<String>::new()));

        let stderr_reader = child.stderr.take().map(|stderr| {
            let errors = errors.clone();

            std::thread::spawn(move || {
                for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                    if let Some(message) = line.strip_prefix("ERROR:")
                        && let Ok(mut errors) = errors.lock()
                    {
                        errors.push(message.trim().to_string());
                    }
                }
            })
        });

        let mut stdout = String::new();

        if let Some(out) = child.stdout.take() {
            for line in BufReader::new(out).lines().map_while(Result::ok) {
                on_line(&line);
                stdout.push_str(&line);
                stdout.push('\n');
            }
        }

        let status = child.wait().map_err(|e| e.to_string());

        if let Some(reader) = stderr_reader {
            let _ = reader.join();
        }

        if let Some(job_id) = job_id
            && let Ok(mut jobs) = jobs().lock()
        {
            jobs.remove(job_id);
        }

        let status = status?;

        if status.success() {
            return Ok(stdout);
        }

        if status.code().is_none() {
            return Err("Cancelled".to_string());
        }

        Err(errors
            .lock()
            .ok()
            .and_then(|errors| errors.last().cloned())
            .unwrap_or_else(|| format!("yt-dlp exited with code {}", status.code().unwrap_or(-1))))
    }

    fn read_version(&self) -> Result<String, String> {
        self.run(&["--version".to_string()], None, None, |_| {})
            .map(|out| out.trim().to_string())
    }

    /// Look a link up with yt-dlp. Everything
    /// goes through `proxy` when one is given.
    pub fn probe(
        &self,
        url: &str,
        no_playlist: bool,
        proxies: Option<&Proxies>,
    ) -> Result<ProbeResult, String> {
        if !self.ready {
            return Err("yt-dlp is not installed yet".to_string());
        }

        let mut args = vec!["-J".to_string(), "--flat-playlist".to_string()];
        if no_playlist {
            args.push("--no-playlist".to_string());
        }
        args.push("--".to_string());
        args.push(url.to_string());

        let info = match self
            .run(&args, proxies, None, |_| {})
            .and_then(|stdout| serde_json::from_str::<Value>(&stdout).map_err(|e| e.to_string()))
        {
            Ok(info) => info,
            Err(err) => return Err(err),
        };

        let is_playlist = info["_type"] == "playlist" || info["entries"].is_array();

        let entries = if is_playlist {
            info["entries"]
                .as_array()
                .map(|entries| {
                    entries
                        .iter()
                        .filter(|entry| !entry.is_null())
                        .map(|entry| ProbeEntry {
                            url: first_text(entry, &["url", "webpage_url", "original_url"]),
                            title: {
                                let title = first_text(entry, &["title", "id"]);
                                if title.is_empty() {
                                    "Untitled".to_string()
                                } else {
                                    title
                                }
                            },
                            duration: entry["duration"].as_f64().unwrap_or(0.),
                            thumbnail: best_thumbnail(entry),
                        })
                        .filter(|entry| !entry.url.is_empty())
                        .collect()
                })
                .unwrap_or_default()
        } else {
            Vec::new()
        };

        Ok(ProbeResult {
            is_playlist,
            url: {
                let page = text(&info["webpage_url"]);
                if page.is_empty() {
                    url.to_string()
                } else {
                    page
                }
            },
            id: text(&info["id"]),
            title: {
                let title = text(&info["title"]);
                if title.is_empty() {
                    "Untitled".to_string()
                } else {
                    title
                }
            },
            uploader: first_text(&info, &["uploader", "channel"]),
            duration: info["duration"].as_f64().unwrap_or(0.),
            view_count: info["view_count"].as_u64().unwrap_or(0),
            thumbnail: best_thumbnail(&info),
            entries,
        })
    }

    /// Download one item into `job.folder` and describe it as a `MediaInput` for the API.
    /// `progress` receives `(fraction, status)`.
    pub fn download(
        &self,
        job: &DownloadJob,
        local_root: &str,
        mut progress: impl FnMut(f32, &str),
    ) -> Result<Downloaded, String> {
        if !self.ready {
            return Err("yt-dlp is not installed yet".to_string());
        }

        let root = Path::new(local_root)
            .canonicalize()
            .map_err(|_| "Local media directory is not set".to_string())?;

        fs::create_dir_all(&job.folder).map_err(|e| e.to_string())?;
        let folder = Path::new(&job.folder)
            .canonicalize()
            .map_err(|e| e.to_string())?;

        // Stored locations are relative to the local media directory, so anything outside
        // it could never be found again by the other clients.
        if !folder.starts_with(&root) {
            return Err("The save folder must be inside the Local Media Directory".to_string());
        }

        let mut file_name = safe_path_segment(&job.file_name);
        if file_name.is_empty() {
            file_name = "download".to_string();
        }

        let output = format!(
            "{}.%(ext)s",
            folder.join(&file_name).to_string_lossy().replace('%', "%%")
        );

        let mut args: Vec<String> = [
            "--newline",
            "--progress",
            "--quiet",
            "--no-mtime",
            "--no-playlist",
            "--progress-template",
            "download:LPPROG%(progress)j",
            "--print",
            "after_move:LPINFO%()j",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();

        args.extend(format_args(&job.options, self.has_ffmpeg));
        args.extend(["-o".to_string(), output, "--".to_string(), job.url.clone()]);

        let mut info = Value::Null;

        let result = self.run(&args, job.proxy.as_ref(), Some(&job.job_id), |line| {
            if let Some(payload) = line.strip_prefix("LPPROG") {
                // A partial line fails to parse; the next one will do.
                if let Ok(p) = serde_json::from_str::<Value>(payload) {
                    let total = p["total_bytes"]
                        .as_f64()
                        .or(p["total_bytes_estimate"].as_f64())
                        .unwrap_or(0.);
                    let done = p["downloaded_bytes"].as_f64().unwrap_or(0.);

                    // Separate video and audio streams download one after the other, so
                    // progress restarts at 0 for the second stream.
                    progress(
                        if total > 0. {
                            (done / total) as f32
                        } else {
                            0.
                        },
                        if p["status"] == "finished" {
                            "processing"
                        } else {
                            "downloading"
                        },
                    );
                }
            } else if let Some(payload) = line.strip_prefix("LPINFO")
                && let Ok(parsed) = serde_json::from_str::<Value>(payload)
            {
                info = parsed;
            }
        });

        if let Err(err) = result {
            cleanup_partial(&folder, &file_name);
            return Err(err);
        }

        let file_path = PathBuf::from(first_text(&info, &["filepath", "_filename"]));
        if file_path.as_os_str().is_empty() || !file_path.is_file() {
            return Err("Download finished but no file was produced".to_string());
        }

        progress(1., "processing");

        let relative = file_path
            .canonicalize()
            .ok()
            .and_then(|p| p.strip_prefix(&root).ok().map(Path::to_path_buf))
            .unwrap_or_else(|| file_path.clone());

        let location = format!(
            "/{}",
            relative
                .to_string_lossy()
                .replace(std::path::MAIN_SEPARATOR, "/")
        );

        let ext = file_path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_lowercase())
            .unwrap_or_default();

        let is_audio = job.options.mode == "audio";
        let id = text(&info["id"]);

        let title = text(&info["title"]);
        let description = text(&info["description"]);
        let thumbnail_url = best_thumbnail(&info);

        let thumbnail = fetch_thumbnail(&thumbnail_url, &job.job_id, job.proxy.as_ref());

        let mut metadata: Vec<Value> = Vec::new();
        let mut push =
            |name: &str, value: Value| metadata.push(json!({ "name": name, "value": value }));

        let duration = info["duration"].as_f64().unwrap_or(0.);
        if duration > 0. {
            push("totalTime", json!((duration * 1000.).floor() as u64));
        }

        // Not every container is readable by the tag reader; yt-dlp's info is enough.
        let (bitrate, sample_rate, parsed_duration) = audio_properties(&file_path);
        if let Some(bitrate) = bitrate {
            push("bitrate", json!(bitrate));
        }
        if let Some(sample_rate) = sample_rate {
            push("sampleRate", json!(sample_rate));
        }
        if duration <= 0.
            && let Some(parsed) = parsed_duration
        {
            push("totalTime", json!(parsed));
        }

        let artist = first_text(&info, &["artist", "uploader", "channel"]);
        if !artist.is_empty() {
            push("artist", json!(artist));
        }

        if let Some(year) = text(&info["upload_date"])
            .get(..4)
            .and_then(|y| y.parse::<u32>().ok())
        {
            push("year", json!(year));
        }

        let is_youtube = info["extractor_key"] == "Youtube";
        if is_youtube {
            push("youtubeID", json!(id));
        }

        if let Some(playlist) = &job.playlist {
            push("album", json!(playlist.title));
            push("mediaNumber", json!(playlist.index));
            push("mediaCount", json!(playlist.count));

            // The server copies this onto the album it creates for the playlist.
            if is_youtube && !playlist.id.is_empty() {
                push("youtubePlaylistID", json!(playlist.id));
            }
        }

        push("mediatype", json!(content_type_for(&file_path)));
        push(
            "size",
            json!(fs::metadata(&file_path).map(|m| m.len()).unwrap_or(0)),
        );
        push("location", json!(location));
        push(
            "kind",
            json!(match ext.as_str() {
                "mp4" => "MPEG-4 video file",
                "mp3" => "MPEG audio file",
                "m4a" => "MPEG-4 audio file",
                _ => "",
            }),
        );

        let bookmarks: Vec<Value> = info["chapters"]
            .as_array()
            .map(|chapters| {
                chapters
                    .iter()
                    .map(|c| json!({ "note": text(&c["title"]), "time": c["start_time"].as_f64().unwrap_or(0.) }))
                    .collect()
            })
            .unwrap_or_default();

        let now = now_iso();

        // Artwork is filled in once the media exists: the thumbnail is uploaded to the
        // bucket under the new media's id (see `Downloaded::thumbnail`).
        let media = json!({
            "name": if title.is_empty() { file_name } else { title },
            "mediaType": if is_audio { media_type::AUDIO_TRACK } else { media_type::VIDEO_TRACK },
            "dateAdded": now,
            "dateModified": now,
            "rating": 0,
            "description": description,
            "bookmarks": bookmarks,
            "artwork": [],
            "tags": info["tags"].as_array().cloned().unwrap_or_default(),
            "metadata": metadata
        });

        Ok(Downloaded { media, thumbnail })
    }
}

/// A finished download: the `MediaInput` for the API, plus the thumbnail fetched to a
/// temporary file, waiting to be uploaded as the media's cover once it has an id.
pub struct Downloaded {
    pub media: Value,
    pub thumbnail: Option<PathBuf>,
}

const MAX_REDIRECTS: usize = 8;

/// GET `url`, following redirects, each request through the proxy for its scheme (so an
/// http→https redirect switches to the HTTPS proxy). A proxy ureq can't speak fails the
/// request instead of quietly going direct.
fn get_through(url: &str, proxies: Option<&Proxies>) -> Result<ureq::Response, String> {
    let mut current = url::Url::parse(url).map_err(|e| e.to_string())?;

    for _ in 0..=MAX_REDIRECTS {
        let mut builder = ureq::AgentBuilder::new()
            .redirects(0)
            .timeout_connect(Duration::from_secs(15))
            .timeout(Duration::from_secs(45));

        if let Some(proxy) = proxies
            .and_then(|p| p.for_url(current.as_str()))
            .filter(|p| !p.is_empty())
        {
            let proxy =
                ureq::Proxy::new(proxy).map_err(|_| format!("Unsupported proxy: {proxy}"))?;
            builder = builder.proxy(proxy);
        }

        let response = builder
            .build()
            .get(current.as_str())
            .call()
            .map_err(|e| e.to_string())?;

        if (300..400).contains(&response.status())
            && let Some(location) = response.header("location")
        {
            current = current.join(location).map_err(|e| e.to_string())?;
            if !matches!(current.scheme(), "http" | "https") {
                return Err(format!("Redirected to an unsupported link: {current}"));
            }
            continue;
        }

        return Ok(response);
    }

    Err("Too many redirects".to_string())
}

/// Fetch the thumbnail into the temp directory. The extension comes from the bytes, not
/// the URL — YouTube serves webp from paths that don't always say so, and the extension
/// decides the content type the upload is signed for.
fn fetch_thumbnail(url: &str, job_id: &str, proxies: Option<&Proxies>) -> Option<PathBuf> {
    if url.is_empty() {
        return None;
    }

    // Through the download's proxies, like everything else about the download.
    let mut bytes = Vec::new();
    get_through(url, proxies)
        .ok()?
        .into_reader()
        .take(32 * 1024 * 1024)
        .read_to_end(&mut bytes)
        .ok()?;

    let ext = match bytes.as_slice() {
        [0x89, b'P', b'N', b'G', ..] => "png",
        [0xFF, 0xD8, 0xFF, ..] => "jpg",
        [
            b'R',
            b'I',
            b'F',
            b'F',
            _,
            _,
            _,
            _,
            b'W',
            b'E',
            b'B',
            b'P',
            ..,
        ] => "webp",
        [b'G', b'I', b'F', b'8', ..] => "gif",
        _ => return None,
    };

    let dir = std::env::temp_dir().join("lumiere-player-thumbnails");
    fs::create_dir_all(&dir).ok()?;

    let target = dir.join(format!("{}.{ext}", safe_path_segment(job_id)));
    fs::write(&target, bytes).ok()?;
    Some(target)
}

fn cleanup_partial(folder: &Path, file_name: &str) {
    let Ok(entries) = fs::read_dir(folder) else {
        return;
    };

    let prefix = format!("{file_name}.");

    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();

        let leftover = name.ends_with(".part")
            || name.ends_with(".ytdl")
            || name.ends_with(".temp")
            || name.contains(".part-Frag")
            || name
                .strip_prefix(&prefix)
                .and_then(|rest| rest.strip_prefix('f'))
                .is_some_and(|rest| rest.starts_with(|c: char| c.is_ascii_digit()));

        if name.starts_with(&prefix) && leftover {
            let _ = fs::remove_file(entry.path());
        }
    }
}

impl YtDlp {
    /// Called once at startup: fetch the binary if it isn't there yet, then look for updates.
    pub fn init(store: Entity<Store>, cx: &mut App) {
        cx.set_global(YtDlp {
            status: YtDlpStatus {
                state: "missing".to_string(),
                ffmpeg_state: "missing".to_string(),
                ..Default::default()
            },
            ffmpeg_dir: None,
            store,
            installing: false,
            installing_ffmpeg: false,
        });

        let setup = cx.background_spawn(async move {
            let js_runtime = find_js_runtime();
            let system_ffmpeg = find_system_ffmpeg();
            let managed_ffmpeg =
                system_ffmpeg.is_none() && runs_ok(&bin_dir().join(exe_name("ffmpeg")));

            let runner = Runner {
                ready: true,
                has_ffmpeg: false,
                ffmpeg_dir: None,
                js_runtime: js_runtime.clone(),
            };

            // A corrupt binary (interrupted copy, wrong arch) is replaced rather than reported.
            let version = bin_path()
                .is_file()
                .then(|| runner.read_version().ok())
                .flatten();

            (js_runtime, system_ffmpeg, managed_ffmpeg, version)
        });

        cx.spawn(async move |cx: &mut AsyncApp| {
            let (js_runtime, system_ffmpeg, managed_ffmpeg, version) = setup.await;

            cx.update(|cx| {
                Self::patch(cx, |yt| {
                    yt.status.js_runtime = js_runtime;

                    // Prefer an ffmpeg the user already has (usually newer), then our own
                    // copy, and only download when there is neither.
                    if let Some(dir) = system_ffmpeg {
                        yt.ffmpeg_dir = Some(dir);
                        yt.status.ffmpeg = true;
                        yt.status.ffmpeg_state = "ready".to_string();
                        yt.status.ffmpeg_source = "system".to_string();
                    } else if managed_ffmpeg {
                        yt.ffmpeg_dir = Some(bin_dir());
                        yt.status.ffmpeg = true;
                        yt.status.ffmpeg_state = "ready".to_string();
                        yt.status.ffmpeg_source = "managed".to_string();
                    }

                    if let Some(version) = &version {
                        yt.status.state = "ready".to_string();
                        yt.status.version = version.clone();
                    }
                });

                if !Self::status(cx).ffmpeg {
                    Self::install_ffmpeg(cx);
                }

                if version.is_none() {
                    Self::install(cx);
                }

                Self::check_update(false, cx);
            });
        })
        .detach();
    }

    pub fn status(cx: &App) -> YtDlpStatus {
        cx.try_global::<YtDlp>()
            .map(|yt| yt.status.clone())
            .unwrap_or_default()
    }

    pub fn runner(cx: &App) -> Runner {
        let yt = cx.global::<YtDlp>();

        Runner {
            ready: yt.status.state == "ready",
            has_ffmpeg: yt.status.ffmpeg,
            ffmpeg_dir: yt.ffmpeg_dir.clone(),
            js_runtime: yt.status.js_runtime.clone(),
        }
    }

    fn patch(cx: &mut App, edit: impl FnOnce(&mut YtDlp)) {
        edit(cx.global_mut::<YtDlp>());
        cx.refresh_windows();
    }

    fn toast(cx: &mut App, kind: ToastKind, message: String) {
        let store = cx.global::<YtDlp>().store.clone();
        store.update(cx, |store, cx| store.toast(kind, message, cx));
    }

    pub fn install(cx: &mut App) {
        if cx.global::<YtDlp>().installing {
            return;
        }

        Self::patch(cx, |yt| {
            yt.installing = true;
            yt.status.state = "installing".to_string();
            yt.status.progress = 0.;
            yt.status.error.clear();
        });

        let runner = Self::runner(cx);
        let (progress, updates) = async_channel::unbounded::<f32>();

        let job = cx.background_spawn(async move {
            download_binary(
                &format!("{RELEASE_DOWNLOAD}/{}", release_asset()),
                &bin_path(),
                false,
                |fraction| {
                    let _ = progress.try_send(fraction);
                },
            )
            .and_then(|_| runner.read_version())
        });

        cx.spawn(async move |cx: &mut AsyncApp| {
            while let Ok(fraction) = updates.recv().await {
                cx.update(|cx| Self::patch(cx, |yt| yt.status.progress = fraction));
            }

            let result = job.await;

            cx.update(|cx| {
                let announce = match &result {
                    Ok(version) => (ToastKind::Success, format!("yt-dlp updated to {version}")),
                    Err(err) => (
                        ToastKind::Error,
                        format!("Could not download yt-dlp: {err}"),
                    ),
                };

                Self::patch(cx, |yt| {
                    yt.installing = false;

                    match result {
                        Ok(version) => {
                            yt.status.update_available =
                                !yt.status.latest.is_empty() && yt.status.latest > version;
                            yt.status.state = "ready".to_string();
                            yt.status.version = version;
                            yt.status.progress = 1.;
                        }
                        Err(err) => {
                            yt.status.state =
                                if bin_path().is_file() && !yt.status.version.is_empty() {
                                    "ready"
                                } else {
                                    "error"
                                }
                                .to_string();
                            yt.status.error = format!("Could not download yt-dlp: {err}");
                        }
                    }
                });

                Self::toast(cx, announce.0, announce.1);
            });
        })
        .detach();
    }

    // ffmpeg and ffprobe are fetched together; ffmpeg is roughly nine tenths of the bytes.
    pub fn install_ffmpeg(cx: &mut App) {
        if cx.global::<YtDlp>().installing_ffmpeg {
            return;
        }

        Self::patch(cx, |yt| {
            yt.installing_ffmpeg = true;
            yt.status.ffmpeg_state = "installing".to_string();
            yt.status.ffmpeg_progress = 0.;
            yt.status.ffmpeg_error.clear();
        });

        let (progress, updates) = async_channel::unbounded::<f32>();

        let job = cx.background_spawn(async move {
            let platform = ffmpeg_platform();
            let ffmpeg = bin_dir().join(exe_name("ffmpeg"));

            download_binary(
                &format!("{FFMPEG_DOWNLOAD}/ffmpeg-{platform}.gz"),
                &ffmpeg,
                true,
                |fraction| {
                    let _ = progress.try_send(fraction * 0.9);
                },
            )?;

            download_binary(
                &format!("{FFMPEG_DOWNLOAD}/ffprobe-{platform}.gz"),
                &bin_dir().join(exe_name("ffprobe")),
                true,
                |fraction| {
                    let _ = progress.try_send(0.9 + fraction * 0.1);
                },
            )?;

            if !runs_ok(&ffmpeg) {
                return Err("the downloaded ffmpeg does not run on this system".to_string());
            }

            Ok(())
        });

        cx.spawn(async move |cx: &mut AsyncApp| {
            while let Ok(fraction) = updates.recv().await {
                cx.update(|cx| Self::patch(cx, |yt| yt.status.ffmpeg_progress = fraction));
            }

            let result = job.await;

            cx.update(|cx| {
                let announce = match &result {
                    Ok(()) => (ToastKind::Success, "ffmpeg installed".to_string()),
                    Err(err) => (
                        ToastKind::Error,
                        format!("Could not download ffmpeg: {err}"),
                    ),
                };

                Self::patch(cx, |yt| {
                    yt.installing_ffmpeg = false;

                    match result {
                        Ok(()) => {
                            yt.ffmpeg_dir = Some(bin_dir());
                            yt.status.ffmpeg = true;
                            yt.status.ffmpeg_state = "ready".to_string();
                            yt.status.ffmpeg_source = "managed".to_string();
                            yt.status.ffmpeg_progress = 1.;
                        }
                        Err(err) => {
                            yt.status.ffmpeg_state =
                                if yt.status.ffmpeg { "ready" } else { "error" }.to_string();
                            yt.status.ffmpeg_error = format!("Could not download ffmpeg: {err}");
                        }
                    }
                });

                Self::toast(cx, announce.0, announce.1);
            });
        })
        .detach();
    }

    /// Look up the latest release. `announce` reports "up to date" for a check the user
    /// asked for; the one at startup stays quiet.
    pub fn check_update(announce: bool, cx: &mut App) {
        let lookup = cx.background_spawn(async move {
            agent()
                .get(RELEASES_API)
                .set("Accept", "application/vnd.github+json")
                .call()
                .ok()
                .and_then(|res| res.into_json::<Value>().ok())
                .map(|body| text(&body["tag_name"]))
                .filter(|tag| !tag.is_empty())
        });

        cx.spawn(async move |cx: &mut AsyncApp| {
            let Some(latest) = lookup.await else { return };

            cx.update(|cx| {
                // Release tags are zero-padded dates (2026.08.19, 2026.08.19.1), so they
                // sort as strings.
                Self::patch(cx, |yt| {
                    yt.status.update_available =
                        !yt.status.version.is_empty() && latest > yt.status.version;
                    yt.status.latest = latest;
                });

                let status = Self::status(cx);
                if announce && !status.update_available && !status.version.is_empty() {
                    Self::toast(cx, ToastKind::Success, "yt-dlp is up to date".to_string());
                }
            });
        })
        .detach();
    }
}
