//! Blocking GraphQL/HTTP client. Every call here runs on GPUI's background executor; the
//! store hops back to the main thread with the result.

use std::collections::BTreeMap;
use std::fs;
use std::io::{BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use serde_json::{Value, json};

// A hung socket never rejects on its own, so an unreachable server would otherwise look
// like a request that is merely slow. Well above any real GraphQL response time.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(60);
const PROBE_TIMEOUT: Duration = Duration::from_secs(8);

#[derive(Clone, Debug, PartialEq)]
pub enum ApiError {
    /// Nothing answered: offline, DNS failure, timeout, connection reset. Nothing else in
    /// the offline queue can get through either.
    Unreachable,
    /// A server answered with a status worth retrying (5xx from the API or a proxy in front
    /// of it, 429 rate limiting). Says nothing about the entries behind this one.
    Server(u16),
    /// The session is gone. Worth retrying, but only once the user has signed back in.
    Auth,
    /// An application error that would fail identically on every replay. Keyed by field
    /// for validation errors, otherwise under `general`.
    App(BTreeMap<String, String>),
}

impl ApiError {
    fn general(message: impl Into<String>) -> Self {
        ApiError::App(BTreeMap::from([("general".to_string(), message.into())]))
    }

    /// "Try again later": unreachable, or a retryable status.
    pub fn is_network(&self) -> bool {
        matches!(self, ApiError::Unreachable | ApiError::Server(_))
    }

    pub fn is_unreachable(&self) -> bool {
        matches!(self, ApiError::Unreachable)
    }

    pub fn is_auth(&self) -> bool {
        matches!(self, ApiError::Auth)
    }

    pub fn fields(&self) -> BTreeMap<String, String> {
        match self {
            ApiError::App(fields) => fields.clone(),
            other => BTreeMap::from([("general".to_string(), other.message())]),
        }
    }

    pub fn message(&self) -> String {
        match self {
            ApiError::Unreachable => "Offline or network error".to_string(),
            ApiError::Server(status) => format!("Server error ({status})"),
            ApiError::Auth => "Unauthenticated".to_string(),
            ApiError::App(fields) => fields
                .get("general")
                .cloned()
                .unwrap_or_else(|| fields.values().cloned().collect::<Vec<_>>().join(", ")),
        }
    }
}

pub struct Api {
    agent: ureq::Agent,
    cookie_path: PathBuf,
}

impl Api {
    /// The session cookie better-auth sets is persisted next to the settings so a relaunch
    /// stays signed in, the way the Electron profile kept it.
    pub fn new(cookie_path: PathBuf) -> Arc<Self> {
        let store = fs::File::open(&cookie_path)
            .ok()
            .and_then(|file| cookie_store::serde::json::load_all(BufReader::new(file)).ok())
            .unwrap_or_default();

        let agent = ureq::AgentBuilder::new()
            .timeout(REQUEST_TIMEOUT)
            .cookie_store(store)
            .user_agent(concat!("LumierePlayer/", env!("CARGO_PKG_VERSION")))
            .build();

        Arc::new(Self { agent, cookie_path })
    }

    pub fn save_cookies(&self) {
        let mut buffer = Vec::new();
        let saved = cookie_store::serde::json::save_incl_expired_and_nonpersistent(
            &self.agent.cookie_store(),
            &mut buffer,
        );

        if saved.is_ok() {
            write_private(&self.cookie_path, &buffer);
        }
    }

    pub fn clear_cookies(&self) {
        let _ = fs::remove_file(&self.cookie_path);
    }

    pub fn graphql(&self, base: &str, query: &str, variables: Value) -> Result<Value, ApiError> {
        let url = format!("{}/api/v1/graphql", base.trim_end_matches('/'));

        let response = self
            .agent
            .post(&url)
            .send_json(json!({ "query": query, "variables": variables }));

        let body: Value = match response {
            Ok(res) => res
                .into_json()
                .map_err(|err| ApiError::general(err.to_string()))?,
            // A 5xx/429 came from a server we did reach, so it must not read as offline —
            // it just means this request should be tried again later.
            Err(ureq::Error::Status(status, _)) if status >= 500 || status == 429 => {
                return Err(ApiError::Server(status));
            }
            Err(ureq::Error::Status(status, _)) => {
                return Err(ApiError::general(format!(
                    "Request failed with status code {status}"
                )));
            }
            Err(ureq::Error::Transport(_)) => return Err(ApiError::Unreachable),
        };

        if let Some(error) = body
            .get("errors")
            .and_then(|e| e.as_array())
            .and_then(|e| e.first())
        {
            let extensions = error.get("extensions");

            if extensions
                .and_then(|e| e.get("code"))
                .and_then(|c| c.as_str())
                == Some("UNAUTHENTICATED")
            {
                return Err(ApiError::Auth);
            }

            if let Some(validation) = extensions
                .and_then(|e| e.get("validationErrors"))
                .and_then(|v| v.as_array())
            {
                let fields = validation
                    .iter()
                    .filter_map(|v| {
                        Some((
                            v.get("path")?.as_str()?.to_string(),
                            v.get("message")?.as_str()?.to_string(),
                        ))
                    })
                    .collect();

                return Err(ApiError::App(fields));
            }

            return Err(ApiError::general(
                error
                    .get("message")
                    .and_then(|m| m.as_str())
                    .unwrap_or("Unknown"),
            ));
        }

        self.save_cookies();

        Ok(body.get("data").cloned().unwrap_or(Value::Null))
    }

    /// The reachability probe: an unauthenticated introspection of the root type. Any HTTP
    /// answer at all proves the server is there; only a transport failure counts as down.
    pub fn probe(&self, base: &str) -> bool {
        let url = format!("{}/api/v1/graphql", base.trim_end_matches('/'));

        !matches!(
            self.agent
                .get(&url)
                .query("query", "{__typename}")
                .timeout(PROBE_TIMEOUT)
                .call(),
            Err(ureq::Error::Transport(_))
        )
    }

    /// The `Cookie` header this session would send to `url`. The store matches cookies by
    /// domain and path, so only the API's own host gets one — never a third-party URL.
    fn cookie_header(&self, url: &str) -> Option<String> {
        let parsed = url::Url::parse(url).ok()?;
        let store = self.agent.cookie_store();
        let pairs: Vec<String> = store
            .get_request_values(&parsed)
            .map(|(name, value)| format!("{name}={value}"))
            .collect();

        (!pairs.is_empty()).then(|| pairs.join("; "))
    }

    /// Whether `url` is on the API's host, so it may be the authenticated `/files` route
    /// (private bucket) and has to go through `resolve_storage_url` before a reader that
    /// can't send the session cookie (the player, ffmpeg) opens it.
    pub fn needs_auth(&self, url: &str) -> bool {
        self.cookie_header(url).is_some()
    }

    /// The API serves a private bucket at `/files/<bucket>/<key>`: it checks the session and
    /// redirects to a short-lived presigned URL. Make that request with the session cookie
    /// and return where it points, so the bytes are then fetched without the cookie (it never
    /// reaches the storage host). Any other URL, or a response that isn't a redirect, comes
    /// back unchanged.
    pub fn resolve_storage_url(&self, url: &str) -> Result<String, ApiError> {
        let Some(cookie) = self.cookie_header(url) else {
            return Ok(url.to_string());
        };

        let response = ureq::AgentBuilder::new()
            .timeout(REQUEST_TIMEOUT)
            .redirects(0)
            .user_agent(concat!("LumierePlayer/", env!("CARGO_PKG_VERSION")))
            .build()
            .get(url)
            .set("Cookie", &cookie)
            .call()
            .map_err(|err| match err {
                ureq::Error::Status(401, _) => ApiError::Auth,
                err => transport_error(err),
            })?;

        match response.header("location") {
            Some(location) if (300..400).contains(&response.status()) => Ok(location.to_string()),
            _ => Ok(url.to_string()),
        }
    }

    pub fn get_bytes(&self, url: &str) -> Result<Vec<u8>, ApiError> {
        let url = self.resolve_storage_url(&request_url(url))?;
        let response = plain_agent().get(&url).call().map_err(transport_error)?;

        let mut bytes = Vec::new();
        response
            .into_reader()
            .take(64 * 1024 * 1024)
            .read_to_end(&mut bytes)
            .map_err(|_| ApiError::Unreachable)?;

        Ok(bytes)
    }

    pub fn get_text(&self, url: &str) -> Result<String, ApiError> {
        Ok(String::from_utf8_lossy(&self.get_bytes(url)?).into_owned())
    }

    /// Stream `url` into `target`, reporting `(loaded, total)` as it goes.
    pub fn download(
        &self,
        url: &str,
        target: &Path,
        mut progress: impl FnMut(u64, u64),
    ) -> Result<(), ApiError> {
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|err| ApiError::general(err.to_string()))?;
        }

        let url = self.resolve_storage_url(&request_url(url))?;
        let response = plain_agent().get(&url).call().map_err(transport_error)?;

        let total = response
            .header("content-length")
            .and_then(|l| l.parse::<u64>().ok())
            .unwrap_or(0);

        // Write beside the target and rename, so an interrupted transfer never leaves a
        // truncated file that playback would later mistake for a finished download.
        let partial = target.with_extension("part");
        let mut file =
            fs::File::create(&partial).map_err(|err| ApiError::general(err.to_string()))?;
        let mut reader = response.into_reader();
        let mut buffer = vec![0u8; 256 * 1024];
        let mut loaded = 0u64;
        let mut last_report = 0u64;

        loop {
            let read = match reader.read(&mut buffer) {
                Ok(0) => break,
                Ok(read) => read,
                Err(_) => {
                    let _ = fs::remove_file(&partial);
                    return Err(ApiError::Unreachable);
                }
            };

            if let Err(err) = file.write_all(&buffer[..read]) {
                let _ = fs::remove_file(&partial);
                return Err(ApiError::general(err.to_string()));
            }

            loaded += read as u64;

            if loaded - last_report >= 512 * 1024 {
                last_report = loaded;
                progress(loaded, total);
            }
        }

        progress(loaded, total.max(loaded));
        drop(file);

        fs::rename(&partial, target).map_err(|err| ApiError::general(err.to_string()))
    }

    /// PUT a local file to a pre-signed URL, reporting `(loaded, total)`.
    pub fn upload(
        &self,
        url: &str,
        file: &Path,
        content_type: &str,
        progress: impl FnMut(u64, u64),
    ) -> Result<(), ApiError> {
        let source = fs::File::open(file).map_err(|err| ApiError::general(err.to_string()))?;
        let total = source.metadata().map(|m| m.len()).unwrap_or(0);

        let reader = ProgressReader {
            inner: source,
            loaded: 0,
            total,
            last_report: 0,
            progress,
        };

        plain_agent()
            .put(url)
            .set("Content-Type", content_type)
            .set("Content-Length", &total.to_string())
            .send(reader)
            .map(|_| ())
            .map_err(transport_error)
    }
}

struct ProgressReader<R, F> {
    inner: R,
    loaded: u64,
    total: u64,
    last_report: u64,
    progress: F,
}

impl<R: Read, F: FnMut(u64, u64)> Read for ProgressReader<R, F> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let read = self.inner.read(buf)?;
        self.loaded += read as u64;

        if read == 0 || self.loaded - self.last_report >= 512 * 1024 {
            self.last_report = self.loaded;
            (self.progress)(self.loaded, self.total);
        }

        Ok(read)
    }
}

// Storage requests (artwork, media, signed uploads) never carry the API session.
fn plain_agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(30))
        .user_agent(concat!("LumierePlayer/", env!("CARGO_PKG_VERSION")))
        .build()
}

fn transport_error(err: ureq::Error) -> ApiError {
    match err {
        ureq::Error::Status(status, _) if status >= 500 || status == 429 => {
            ApiError::Server(status)
        }
        ureq::Error::Status(status, _) => {
            ApiError::general(format!("Request failed with status code {status}"))
        }
        ureq::Error::Transport(_) => ApiError::Unreachable,
    }
}

/// Stored locations are raw paths ("…/My Album/01 Track.mp3"); percent-encode them for the
/// request unless they already are.
pub fn request_url(url: &str) -> String {
    use percent_encoding::{AsciiSet, CONTROLS, percent_decode_str, utf8_percent_encode};

    // What `encodeURI` escapes: everything but unreserved and reserved URL characters.
    const ENCODE_URI: &AsciiSet = &CONTROLS
        .add(b' ')
        .add(b'"')
        .add(b'<')
        .add(b'>')
        .add(b'`')
        .add(b'{')
        .add(b'}')
        .add(b'|')
        .add(b'\\')
        .add(b'^')
        .add(b'[')
        .add(b']')
        .add(b'%');

    let decoded = percent_decode_str(url).decode_utf8_lossy();

    if decoded == url {
        utf8_percent_encode(url, ENCODE_URI).to_string()
    } else {
        url.to_string()
    }
}

/// Session material: readable by the owner only.
pub fn write_private(path: &Path, bytes: &[u8]) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }

    let partial = path.with_extension("tmp");

    if fs::write(&partial, bytes).is_err() {
        return;
    }

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&partial, fs::Permissions::from_mode(0o600));
    }

    let _ = fs::rename(&partial, path);
}
