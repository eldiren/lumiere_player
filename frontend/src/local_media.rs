//! Reading media files on disk — what the Electron main process did with `music-metadata`
//! for File > Open and for "Sync Media to DB".

use std::path::Path;
use std::time::SystemTime;

use lofty::prelude::*;
use serde_json::{Value, json};

use crate::model::{Media, MetaEntry, media_type};
use crate::util::{content_type_for, new_id};

struct Tags {
    duration_ms: Option<u64>,
    bitrate: Option<u32>,
    sample_rate: Option<u32>,
    title: Option<String>,
    artist: Option<String>,
    album_artist: Option<String>,
    album: Option<String>,
    genre: Option<String>,
    year: Option<u32>,
    track: Option<u32>,
    track_total: Option<u32>,
    disk: Option<u32>,
    disk_total: Option<u32>,
    pictures: usize,
}

fn read_tags(path: &Path) -> Option<Tags> {
    let file = lofty::read_from_path(path).ok()?;
    let properties = file.properties();
    let tag = file.primary_tag().or_else(|| file.first_tag());
    let text = |value: Option<std::borrow::Cow<'_, str>>| {
        value.map(|v| v.to_string()).filter(|v| !v.is_empty())
    };

    Some(Tags {
        duration_ms: Some(properties.duration().as_millis() as u64).filter(|d| *d > 0),
        bitrate: properties.audio_bitrate().or(properties.overall_bitrate()),
        sample_rate: properties.sample_rate(),
        title: text(tag.and_then(|t| t.title())),
        artist: text(tag.and_then(|t| t.artist())),
        album_artist: tag
            .and_then(|t| t.get_string(ItemKey::AlbumArtist))
            .map(str::to_string),
        album: text(tag.and_then(|t| t.album())),
        genre: text(tag.and_then(|t| t.genre())),
        year: tag.and_then(|t| t.date()).map(|d| d.year as u32),
        track: tag.and_then(|t| t.track()),
        track_total: tag.and_then(|t| t.track_total()),
        disk: tag.and_then(|t| t.disk()),
        disk_total: tag.and_then(|t| t.disk_total()),
        pictures: tag.map(|t| t.pictures().len()).unwrap_or(0),
    })
}

fn kind_for(extension: &str) -> &'static str {
    match extension {
        "mp4" => "MPEG-4 video file",
        "mp3" => "MPEG audio file",
        "m4a" => "MPEG-4 audio file",
        _ => "",
    }
}

fn extension(path: &Path) -> String {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_lowercase())
        .unwrap_or_default()
}

fn stem(path: &Path) -> String {
    path.file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default()
}

fn entry(name: &str, value: Value) -> MetaEntry {
    MetaEntry {
        name: name.to_string(),
        value,
    }
}

/// A file opened straight from disk: playable, but never sent to the server.
pub fn parse_media_file(path: &Path) -> Media {
    let tags = read_tags(path);
    let ext = extension(path);
    let mut metadata = Vec::new();

    if let Some(tags) = &tags {
        let mut push = |name: &str, value: Option<Value>| {
            if let Some(value) = value {
                metadata.push(entry(name, value));
            }
        };

        push("totalTime", tags.duration_ms.map(|v| json!(v)));
        push("bitrate", tags.bitrate.map(|v| json!(v)));
        push("sampleRate", tags.sample_rate.map(|v| json!(v)));
        push("artist", tags.artist.clone().map(|v| json!(v)));
        push("albumArtist", tags.album_artist.clone().map(|v| json!(v)));
        push("album", tags.album.clone().map(|v| json!(v)));
        push("genre", tags.genre.clone().map(|v| json!(v)));
        push("year", tags.year.map(|v| json!(v)));
        push("mediaNumber", tags.track.map(|v| json!(v)));
        push("mediaCount", tags.track_total.map(|v| json!(v)));
        push("diskNumber", tags.disk.map(|v| json!(v)));
        push("diskCount", tags.disk_total.map(|v| json!(v)));
        push("artworkCount", Some(json!(tags.pictures)));
    }

    metadata.push(entry("mediatype", json!(content_type_for(path))));
    metadata.push(entry("size", json!(0)));
    metadata.push(entry("location", json!(path.to_string_lossy())));
    metadata.push(entry("kind", json!(kind_for(&ext))));

    Media {
        id: new_id(),
        media_type: if matches!(ext.as_str(), "mp4" | "m4v" | "mov" | "mkv" | "webm") {
            media_type::VIDEO_TRACK
        } else {
            media_type::AUDIO_TRACK
        },
        name: tags
            .and_then(|t| t.title)
            .unwrap_or_else(|| stem(path)),
        metadata,
        ..Default::default()
    }
}

fn iso(time: SystemTime) -> String {
    chrono::DateTime::<chrono::Utc>::from(time)
        .to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub struct SyncOptions {
    pub process_path: String,
    pub files: Vec<String>,
    /// Trust the tags as they are instead of the `<disk>_<name>_<track>_<title>` naming.
    pub raw: bool,
    pub artist: Option<String>,
    pub year: Option<u32>,
    pub local_root: String,
}

/// Build the `MediaInput` list for files already sitting in the local media directory, so
/// the server can index them. `progress` is called with `(fraction, file name)`.
pub fn build_media_inputs(options: &SyncOptions, mut progress: impl FnMut(f32, &str)) -> Vec<Value> {
    let base = Path::new(&options.process_path);
    let album_name = base
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();

    let tokens = |file: &str| -> Vec<String> {
        stem(Path::new(file)).split('_').map(str::to_string).collect()
    };

    let last_tokens = options.files.last().map(|f| tokens(f)).unwrap_or_default();
    let number = |token: Option<&String>| token.and_then(|t| t.trim().parse::<i64>().ok());

    let mut media = Vec::new();

    for (index, file) in options.files.iter().enumerate() {
        let path = base.join(file);

        // Anything the tag reader can't open (cover images, text files) is skipped.
        let Some(tags) = read_tags(&path) else {
            continue;
        };

        let ext = extension(&path);
        let file_tokens = tokens(file);
        let stats = std::fs::metadata(&path).ok();
        let mut metadata = Vec::new();

        let mut push = |name: &str, value: Option<Value>| {
            if let Some(value) = value {
                metadata.push(json!({ "name": name, "value": value }));
            }
        };

        push("totalTime", tags.duration_ms.map(|v| json!(v)));
        push("bitrate", tags.bitrate.map(|v| json!(v)));
        push("sampleRate", tags.sample_rate.map(|v| json!(v)));

        let artist = if options.raw {
            tags.artist.clone()
        } else {
            options.artist.clone().or(tags.artist.clone())
        };
        push("artist", artist.map(|v| json!(v)));
        push("albumArtist", tags.album_artist.clone().map(|v| json!(v)));
        push("album", tags.album.clone().map(|v| json!(v)));
        push("genre", tags.genre.clone().map(|v| json!(v)));
        push("year", Some(json!(tags.year.or(options.year).unwrap_or(0))));
        push("mediatype", Some(json!(content_type_for(&path))));
        push("size", Some(json!(stats.as_ref().map(|s| s.len()).unwrap_or(0))));

        // Stored locations are relative to the local media directory, with URL separators.
        let location = path
            .to_string_lossy()
            .strip_prefix(options.local_root.as_str())
            .map(|rel| rel.replace(std::path::MAIN_SEPARATOR, "/"))
            .unwrap_or_else(|| path.to_string_lossy().into_owned());
        push("location", Some(json!(location)));
        push("kind", Some(json!(kind_for(&ext))));

        if options.raw {
            push("mediaNumber", tags.track.map(|v| json!(v)));
            push("mediaCount", tags.track_total.map(|v| json!(v)));
            push("diskNumber", tags.disk.map(|v| json!(v)));
            push("diskCount", tags.disk_total.map(|v| json!(v)));
        } else if file_tokens.len() == 4 {
            push("diskNumber", number(file_tokens.first()).map(|v| json!(v)));
            push("diskCount", number(last_tokens.first()).map(|v| json!(v)));
            push("diskName", Some(json!(file_tokens[1])));
            push("mediaNumber", number(file_tokens.get(2)).map(|v| json!(v)));
            push("album", Some(json!(album_name)));
        } else {
            push("mediaNumber", number(file_tokens.first()).map(|v| json!(v)));
            push("mediaCount", number(last_tokens.first()).map(|v| json!(v)));
            push("album", Some(json!(album_name)));
        }

        let name = if options.raw {
            tags.title.clone().unwrap_or_else(|| stem(&path))
        } else if file_tokens.len() == 4 {
            file_tokens[3].clone()
        } else {
            file_tokens
                .get(1)
                .cloned()
                .unwrap_or_else(|| stem(&path))
        };

        // Prefer the creation time when the filesystem has a believable one.
        let modified = stats.as_ref().and_then(|s| s.modified().ok());
        let created = stats.as_ref().and_then(|s| s.created().ok());
        let date_added = match (created, modified) {
            (Some(created), Some(modified)) if created <= modified => created,
            (_, Some(modified)) => modified,
            _ => SystemTime::now(),
        };

        media.push(json!({
            "dateModified": iso(SystemTime::now()),
            "dateAdded": iso(date_added),
            "mediaType": if ext == "mp4" { media_type::VIDEO_TRACK } else { media_type::AUDIO_TRACK },
            "rating": 0,
            "name": name,
            "metadata": metadata,
            "tags": [],
            "bookmarks": [],
            "description": "",
            "artwork": []
        }));

        progress(index as f32 / options.files.len() as f32, file);
    }

    media
}

/// Bitrate (kbps), sample rate and duration (ms) of a finished download.
pub fn audio_properties(path: &Path) -> (Option<u32>, Option<u32>, Option<u64>) {
    match read_tags(path) {
        Some(tags) => (tags.bitrate, tags.sample_rate, tags.duration_ms),
        None => (None, None, None),
    }
}
