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
    /// `${STORAGE_URL}/<bucket>` as reported by the API's `storagePrefix` query. Cached so
    /// offline playback can still map media URLs to their downloaded paths.
    #[serde(rename = "storagePrefix")]
    pub storage_prefix: String,
    #[serde(rename = "localMediaDir")]
    pub media_dir: String,
    #[serde(rename = "listenBrainzToken")]
    pub listenbrainz_token: String,
    /// Include media flagged `adult: true` in its metadata in search results.
    #[serde(rename = "showAdultContent")]
    pub show_adult: bool,
    /// Cached so an offline launch stays signed in instead of bouncing to the login screen.
    pub user: Option<User>,
    pub volume: Option<f32>,
    /// The last format chosen in the YouTube download dialog.
    #[serde(rename = "ytFormatOptions")]
    pub youtube_format: Option<crate::ytdlp::FormatOptions>,
    /// Route YouTube downloads (lookups, pages, thumbnails) through `youtube_proxy`.
    #[serde(rename = "ytProxyEnabled")]
    pub youtube_proxy_enabled: bool,
    #[serde(rename = "ytProxyConfig")]
    pub youtube_proxy: ProxySettings,
    /// The single proxy URL older versions kept; read once into `youtube_proxy`.
    #[serde(rename = "ytProxy", skip_serializing)]
    legacy_youtube_proxy: String,
}

const DEFAULT_HTTP_PORT: u16 = 8080;
const DEFAULT_SOCKS_PORT: u16 = 1080;

/// Manual proxy configuration, laid out like a browser's: an HTTP proxy, an HTTPS proxy
/// (or the HTTP one again), and a SOCKS host for whatever those don't cover. A host may
/// carry credentials as `user:password@host`. A port of 0 means the usual default.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct ProxySettings {
    pub http_host: String,
    pub http_port: u16,
    /// Also use the HTTP proxy for HTTPS.
    pub https_same: bool,
    pub https_host: String,
    pub https_port: u16,
    pub socks_host: String,
    pub socks_port: u16,
    /// SOCKS v5 rather than v4.
    pub socks_v5: bool,
}

impl Default for ProxySettings {
    fn default() -> Self {
        Self {
            http_host: String::new(),
            http_port: 0,
            https_same: true,
            https_host: String::new(),
            https_port: 0,
            socks_host: String::new(),
            socks_port: 0,
            socks_v5: true,
        }
    }
}

/// The proxy URL to use for each kind of request; `None` goes direct.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Proxies {
    pub http: Option<String>,
    pub https: Option<String>,
}

impl Proxies {
    /// The proxy for a request to `url`, chosen by its scheme.
    pub fn for_url(&self, url: &str) -> Option<&str> {
        if url
            .get(..8)
            .is_some_and(|s| s.eq_ignore_ascii_case("https://"))
        {
            self.https.as_deref()
        } else {
            self.http.as_deref()
        }
    }
}

// A host as typed, without any scheme or path pasted along with it.
fn bare_host(host: &str) -> &str {
    let host = host.trim();
    let host = host.split_once("://").map_or(host, |(_, rest)| rest);
    host.split('/').next().unwrap_or("").trim()
}

fn proxy_url(scheme: &str, host: &str, port: u16, default_port: u16) -> Option<String> {
    let host = bare_host(host);
    if host.is_empty() {
        return None;
    }

    let port = if port == 0 { default_port } else { port };
    Some(format!("{scheme}://{host}:{port}"))
}

impl ProxySettings {
    /// Per-scheme proxy URLs, or `None` when nothing is filled in. Like a browser, the
    /// SOCKS host takes whatever the HTTP and HTTPS proxies leave uncovered.
    pub fn resolve(&self) -> Option<Proxies> {
        let socks = proxy_url(
            if self.socks_v5 { "socks5" } else { "socks4" },
            &self.socks_host,
            self.socks_port,
            DEFAULT_SOCKS_PORT,
        );
        let http = proxy_url("http", &self.http_host, self.http_port, DEFAULT_HTTP_PORT);
        let https = if self.https_same {
            http.clone()
        } else {
            // An HTTPS proxy still takes the HTTP CONNECT request in the clear.
            proxy_url("http", &self.https_host, self.https_port, DEFAULT_HTTP_PORT)
        };

        let proxies = Proxies {
            http: http.or_else(|| socks.clone()),
            https: https.or(socks),
        };

        (proxies.http.is_some() || proxies.https.is_some()).then_some(proxies)
    }

    /// Read an older single proxy URL (`http://user:pass@host:8080`, `socks5://…`).
    fn from_url(raw: &str) -> Option<Self> {
        let parsed = url::Url::parse(raw.trim())
            .or_else(|_| url::Url::parse(&format!("http://{}", raw.trim())))
            .ok()?;
        let host = parsed.host_str()?.to_string();
        let host = match (parsed.username(), parsed.password()) {
            ("", _) => host,
            (user, Some(pass)) => format!("{user}:{pass}@{host}"),
            (user, None) => format!("{user}@{host}"),
        };
        let port = parsed.port().unwrap_or(0);

        let mut settings = Self::default();
        match parsed.scheme() {
            "socks4" | "socks4a" => {
                settings.socks_host = host;
                settings.socks_port = port;
                settings.socks_v5 = false;
            }
            "socks" | "socks5" | "socks5h" => {
                settings.socks_host = host;
                settings.socks_port = port;
            }
            _ => {
                settings.http_host = host;
                settings.http_port = port;
            }
        }
        Some(settings)
    }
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
        if let Some(mut settings) = fs::read(Self::path())
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Settings>(&bytes).ok())
        {
            let legacy = std::mem::take(&mut settings.legacy_youtube_proxy);
            if !legacy.trim().is_empty()
                && settings.youtube_proxy == ProxySettings::default()
                && let Some(migrated) = ProxySettings::from_url(&legacy)
            {
                settings.youtube_proxy = migrated;
                settings.save();
            }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_like_a_browser() {
        let mut proxy = ProxySettings {
            http_host: "proxy.example.com".into(),
            http_port: 8888,
            ..Default::default()
        };
        let resolved = proxy.resolve().unwrap();
        assert_eq!(resolved.http.as_deref(), Some("http://proxy.example.com:8888"));
        assert_eq!(
            resolved.for_url("https://a.b/c"),
            Some("http://proxy.example.com:8888")
        );

        // HTTPS left to the SOCKS host.
        proxy.https_same = false;
        proxy.socks_host = "s.local".into();
        proxy.socks_v5 = false;
        let resolved = proxy.resolve().unwrap();
        assert_eq!(resolved.https.as_deref(), Some("socks4://s.local:1080"));

        assert_eq!(ProxySettings::default().resolve(), None);
    }

    #[test]
    fn migrates_a_proxy_url() {
        let proxy = ProxySettings::from_url("http://me:pw@proxy.lan:3128").unwrap();
        assert_eq!(proxy.http_host, "me:pw@proxy.lan");
        assert_eq!(proxy.http_port, 3128);
        assert!(proxy.https_same);
    }
}
