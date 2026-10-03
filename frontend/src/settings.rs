//! Preferences and the cached signed-in user. Replaces `electron-store` + `localStorage`.

use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::api::write_private;
use crate::model::User;

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    #[serde(rename = "apiUrl")]
    pub api_url: String,
    #[serde(rename = "storageUrl")]
    pub storage_url: String,
    #[serde(rename = "localMediaDir")]
    pub media_dir: String,
    #[serde(rename = "listenBrainzToken")]
    pub listenbrainz_token: String,
    /// Cached so an offline launch stays signed in instead of bouncing to the login screen.
    pub user: Option<User>,
    pub volume: Option<f32>,
    /// The last format chosen in the YouTube download dialog.
    #[serde(rename = "ytFormatOptions")]
    pub youtube_format: Option<crate::ytdlp::FormatOptions>,
}

// `LUMIERE_PLAYER_DATA_DIR` points the app at a different profile — the equivalent of
// Electron's `--user-data-dir`, for running a second copy or a throwaway test profile.
fn profile_override(leaf: &str) -> Option<PathBuf> {
    std::env::var_os("LUMIERE_PLAYER_DATA_DIR")
        .filter(|dir| !dir.is_empty())
        .map(|dir| PathBuf::from(dir).join(leaf))
}

/// `~/Library/Application Support/lumiere-player-gpui` (and the platform equivalents).
pub fn data_dir() -> PathBuf {
    let dir = profile_override("data").unwrap_or_else(|| {
        dirs::data_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("lumiere-player-gpui")
    });
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn cache_dir() -> PathBuf {
    let dir = profile_override("cache").unwrap_or_else(|| {
        dirs::cache_dir()
            .unwrap_or_else(data_dir)
            .join("lumiere-player-gpui")
    });
    let _ = fs::create_dir_all(&dir);
    dir
}

impl Settings {
    fn path() -> PathBuf {
        data_dir().join("settings.json")
    }

    pub fn load() -> Self {
        if let Some(settings) = fs::read(Self::path())
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        {
            return settings;
        }

        // First run: carry the URLs, media directory and token over from the Electron
        // app's `electron-store` file so the user does not have to re-enter them. The
        // session cookie lives in Chromium's encrypted store and is not carried over.
        let imported: Settings = dirs::data_dir()
            .filter(|_| profile_override("data").is_none())
            .map(|dir| dir.join("lumiere-player").join("config.json"))
            .and_then(|path| fs::read(path).ok())
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();

        let settings = Settings {
            user: None,
            volume: None,
            youtube_format: None,
            ..imported
        };

        settings.save();
        settings
    }

    pub fn save(&self) {
        if let Ok(bytes) = serde_json::to_vec_pretty(self) {
            write_private(&Self::path(), &bytes);
        }
    }
}
