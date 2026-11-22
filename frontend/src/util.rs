use std::collections::hash_map::RandomState;
use std::hash::{BuildHasher, Hasher};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

static COUNTER: AtomicU64 = AtomicU64::new(0);

/// A process-seeded 64-bit random value. `RandomState` is keyed from the OS on creation,
/// which is all the randomness shuffle and local ids need.
pub fn random_u64() -> u64 {
    let mut hasher = RandomState::new().build_hasher();
    hasher.write_u64(COUNTER.fetch_add(1, Ordering::Relaxed));
    hasher.finish()
}

/// A short unique id for client-side records (queue entries, transfers, opened files).
pub fn new_id() -> String {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    format!("{:x}{:08x}", millis, random_u64() as u32)
}

/// Fisher-Yates.
pub fn shuffle<T>(items: &mut [T]) {
    for i in (1..items.len()).rev() {
        let j = (random_u64() % (i as u64 + 1)) as usize;
        items.swap(i, j);
    }
}

pub fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

/// `HH:MM:SS`, the way the web player rendered positions.
pub fn format_time(seconds: f64) -> String {
    let total = if seconds.is_finite() && seconds > 0.0 {
        seconds as u64
    } else {
        0
    };

    format!(
        "{:02}:{:02}:{:02}",
        total / 3600,
        (total % 3600) / 60,
        total % 60
    )
}

/// "3 minutes ago", for the failed-changes view.
pub fn from_now(iso: &str) -> String {
    let Ok(then) = chrono::DateTime::parse_from_rfc3339(iso) else {
        return String::new();
    };

    let seconds = (chrono::Utc::now() - then.with_timezone(&chrono::Utc))
        .num_seconds()
        .max(0);

    let (value, unit) = match seconds {
        0..=44 => return "a few seconds ago".to_string(),
        45..=2699 => ((seconds + 30) / 60, "minute"),
        2700..=77_399 => ((seconds + 1800) / 3600, "hour"),
        _ => ((seconds + 43_200) / 86_400, "day"),
    };

    let value = value.max(1);
    format!("{value} {unit}{} ago", if value == 1 { "" } else { "s" })
}

pub fn plural(count: usize) -> &'static str {
    if count == 1 { "" } else { "s" }
}

/// Downloads mirror the server's folder layout on disk: the API serves every file as
/// `${STORAGE_URL}/<bucket>/<relative-path>` (see `addLocation` in
/// `api/src/lib/server/util/media.ts`), so everything after `storage_prefix` (that
/// `${STORAGE_URL}/<bucket>` base, from the API's `storagePrefix` query) is the path
/// recreated under the local media directory. Before the prefix is known, a `/media/`
/// segment (the default bucket) is used; failing that, the storage URL is stripped.
///
/// Both the downloader and the "is it already on disk?" check go through this, so the path
/// a download writes to is exactly the one playback looks for later.
pub fn server_rel_path(raw_url: &str, storage_prefix: &str, storage_url: &str) -> String {
    if raw_url.is_empty() {
        return String::new();
    }

    const DEFAULT_BUCKET_MARKER: &str = "/media/";

    let prefix = storage_prefix.trim_end_matches('/');

    let rel = if !prefix.is_empty() && raw_url.starts_with(prefix) {
        raw_url[prefix.len()..].trim_start_matches('/').to_string()
    } else if let Some(idx) = raw_url.find(DEFAULT_BUCKET_MARKER) {
        raw_url[idx + DEFAULT_BUCKET_MARKER.len()..].to_string()
    } else if !storage_url.is_empty() {
        raw_url
            .replacen(storage_url, "", 1)
            .trim_start_matches('/')
            .to_string()
    } else {
        raw_url.to_string()
    };

    let rel = rel.split(['?', '#']).next().unwrap_or("").to_string();

    percent_encoding::percent_decode_str(&rel)
        .decode_utf8()
        .map(|s| s.into_owned())
        .unwrap_or(rel)
}

/// Stored local locations may be plain paths or `lofile://` URLs written by the Electron
/// build; both come out as a filesystem path.
pub fn local_path(location: &str) -> Option<String> {
    if let Some(rest) = location.strip_prefix("lofile://") {
        let path = if rest.starts_with('/') {
            rest.to_string()
        } else {
            format!("/{rest}")
        };

        return Some(
            percent_encoding::percent_decode_str(&path)
                .decode_utf8_lossy()
                .into_owned(),
        );
    }

    std::path::Path::new(location)
        .is_absolute()
        .then(|| location.to_string())
}

pub const SUBTITLE_FALLBACK_LANG: &str = "en";

/// Sanitised so the result is safe to use as an S3 key.
pub fn subtitle_file_name(name: &str, lang: &str) -> String {
    let cleaned: String = name
        .trim()
        .chars()
        .filter(|c| c.is_alphanumeric() || matches!(c, '_' | '-' | '.' | ' '))
        .collect();

    format!(
        "{}_{}.vtt",
        cleaned.split_whitespace().collect::<Vec<_>>().join("_"),
        lang.trim().to_lowercase()
    )
}

#[derive(Clone, Debug, PartialEq)]
pub struct Cue {
    pub start: f64,
    pub end: f64,
    pub text: String,
}

fn parse_timestamp(stamp: &str) -> Option<f64> {
    let mut seconds = 0.0;

    for part in stamp.trim().split(':') {
        seconds = seconds * 60.0 + part.replace(',', ".").parse::<f64>().ok()?;
    }

    Some(seconds)
}

/// A small WebVTT reader: cue timings and their text, with inline tags stripped.
pub fn parse_vtt(source: &str) -> Vec<Cue> {
    let mut cues = Vec::new();
    let normalized = source.replace("\r\n", "\n");

    for block in normalized.split("\n\n") {
        let mut lines = block.lines().skip_while(|line| !line.contains("-->"));

        let Some(timing) = lines.next() else { continue };
        let Some((start, rest)) = timing.split_once("-->") else {
            continue;
        };

        let end = rest.split_whitespace().next().unwrap_or("");
        let (Some(start), Some(end)) = (parse_timestamp(start), parse_timestamp(end)) else {
            continue;
        };

        let mut text = String::new();
        let mut in_tag = false;

        for ch in lines.collect::<Vec<_>>().join("\n").chars() {
            match ch {
                '<' => in_tag = true,
                '>' => in_tag = false,
                c if !in_tag => text.push(c),
                _ => {}
            }
        }

        if !text.trim().is_empty() {
            cues.push(Cue {
                start,
                end,
                text: text.trim().to_string(),
            });
        }
    }

    cues
}

pub fn content_type_for(path: &std::path::Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_lowercase())
        .as_deref()
    {
        Some("mp3") => "audio/mpeg",
        Some("mp4") | Some("m4v") => "video/mp4",
        Some("m4a") => "audio/mp4",
        Some("flac") => "audio/flac",
        Some("ogg") | Some("oga") => "audio/ogg",
        Some("opus") => "audio/opus",
        Some("wav") => "audio/wav",
        Some("webm") => "video/webm",
        Some("mkv") => "video/x-matroska",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("gif") => "image/gif",
        Some("vtt") => "text/vtt",
        _ => "application/octet-stream",
    }
}
