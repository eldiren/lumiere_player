//! App updates. The API says which release every client should be on (`GET /api/v1/version`);
//! when that is newer than this build, the GitHub release tagged `v<version>` is fetched and
//! staged beside the installed app in the background, then swapped in when the app quits, or
//! straight away from Preferences' "Restart to update".
//!
//! Only the shipped packages update themselves: the AppImage on Linux, the .app bundle on
//! macOS, the portable folder on Windows. A development build, or one run from somewhere it
//! cannot be replaced, gets a link to the release page instead.

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;

use gpui_kit::{App, AppContext as _, AsyncApp, Entity, Global};
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::settings::data_dir;
use crate::store::{Store, ToastKind};

const REPO: &str = "eldiren/lumiere_player";
const CURRENT: &str = env!("CARGO_PKG_VERSION");
// The first check waits for the library sync to get going; after that a long-running copy
// looks again a few times a day.
const FIRST_CHECK: Duration = Duration::from_secs(15);
const CHECK_INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);
const TIMEOUT: Duration = Duration::from_secs(20);

const WINDOWS_EXE: &str = "Lumiere Player.exe";

#[derive(Clone, Debug, Default, PartialEq)]
pub enum UpdateState {
    #[default]
    Idle,
    Checking,
    Downloading(f32),
    /// Staged; installs on quit.
    Ready,
    /// Newer, but this copy cannot replace itself (or the release has no asset for it).
    Available,
    Error(String),
}

#[derive(Clone, Debug, Default)]
pub struct UpdateStatus {
    pub state: UpdateState,
    /// The newer version the API reports, once its release has been found.
    pub latest: String,
    /// The release's page on GitHub.
    pub page: String,
}

/// How this copy was installed, which decides what an update replaces.
#[derive(Clone, Debug)]
enum Install {
    /// The .AppImage file itself (`$APPIMAGE`).
    AppImage(PathBuf),
    /// The "Lumiere Player.app" bundle.
    Bundle(PathBuf),
    /// The portable folder holding "Lumiere Player.exe" and FFmpeg's DLLs.
    Folder(PathBuf),
}

impl Install {
    fn detect() -> Option<Install> {
        if cfg!(debug_assertions) {
            return None;
        }

        let exe = std::env::current_exe().ok()?;

        if cfg!(target_os = "linux") {
            let image = PathBuf::from(std::env::var_os("APPIMAGE")?);
            image.is_file().then_some(Install::AppImage(image))
        } else if cfg!(target_os = "macos") {
            // A quarantined app run from where it was downloaded is launched from a
            // read-only, randomised copy; replacing that would go nowhere.
            if exe.to_string_lossy().contains("/AppTranslocation/") {
                return None;
            }
            exe.ancestors()
                .find(|p| p.extension().is_some_and(|e| e == "app"))
                .map(|bundle| Install::Bundle(bundle.to_path_buf()))
        } else if cfg!(windows) {
            let dir = exe.parent()?.to_path_buf();
            (exe.file_name()? == WINDOWS_EXE).then_some(Install::Folder(dir))
        } else {
            None
        }
    }

    /// The end of the release asset this copy wants, e.g. "-0.7.3-x86_64.AppImage". The
    /// prefix is left out on purpose: GitHub turns the space in "Lumiere Player" into a dot.
    fn asset_suffix(&self, version: &str) -> String {
        let arch = std::env::consts::ARCH;

        match self {
            Install::AppImage(_) => format!("-{version}-{arch}.AppImage"),
            // `uname -m`, which names the macOS bundles, says arm64 where Rust says aarch64.
            Install::Bundle(_) => format!(
                "-{version}-{}.dmg",
                if arch == "aarch64" { "arm64" } else { arch }
            ),
            Install::Folder(_) => format!("-{version}-{arch}.zip"),
        }
    }

    /// Where the new copy waits until it is swapped in: beside the old one, so the swap is
    /// a rename on the same volume.
    fn staging(&self) -> PathBuf {
        match self {
            Install::AppImage(image) => sibling(image, ".update"),
            Install::Bundle(bundle) => dot_sibling(bundle, ".update"),
            Install::Folder(dir) => dir.join(".update"),
        }
    }

    /// Where the downloaded asset lands.
    fn download_target(&self, asset: &str) -> PathBuf {
        match self {
            Install::AppImage(_) => self.staging(),
            _ => data_dir().join("update").join(asset),
        }
    }

    /// Unpack a downloaded asset into the staging area; returns what `apply` swaps in.
    fn stage(&self, download: &Path) -> Result<PathBuf, String> {
        match self {
            Install::AppImage(_) => {
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    fs::set_permissions(download, fs::Permissions::from_mode(0o755))
                        .map_err(|e| e.to_string())?;
                }
                Ok(download.to_path_buf())
            }
            Install::Bundle(_) => {
                let staging = self.staging();
                let mount = data_dir().join("update").join("mount");
                let _ = fs::remove_dir_all(&staging);
                fs::create_dir_all(&mount).map_err(|e| e.to_string())?;

                run(Command::new("hdiutil")
                    .args([
                        "attach",
                        "-nobrowse",
                        "-readonly",
                        "-noautoopen",
                        "-mountpoint",
                    ])
                    .arg(&mount)
                    .arg(download))?;

                let copied = fs::read_dir(&mount)
                    .map_err(|e| e.to_string())
                    .and_then(|entries| {
                        entries
                            .flatten()
                            .map(|e| e.path())
                            .find(|p| p.extension().is_some_and(|e| e == "app"))
                            .ok_or_else(|| "the disk image holds no app".to_string())
                    })
                    // ditto keeps the bundle's symlinks, permissions and signature intact.
                    .and_then(|app| run(Command::new("ditto").arg(app).arg(&staging)));

                let _ = run(Command::new("hdiutil")
                    .arg("detach")
                    .arg(&mount)
                    .arg("-force"));
                let _ = fs::remove_file(download);
                copied.map(|_| staging)
            }
            Install::Folder(_) => {
                let staging = self.staging();
                let _ = fs::remove_dir_all(&staging);
                fs::create_dir_all(&staging).map_err(|e| e.to_string())?;

                // Windows 10 and later ship bsdtar, which reads zip archives.
                let unpacked = run(Command::new("tar")
                    .arg("-xf")
                    .arg(download)
                    .arg("-C")
                    .arg(&staging));
                let _ = fs::remove_file(download);
                unpacked?;

                // The archive holds the "Lumiere Player" folder; allow for a flat one too.
                std::iter::once(staging.clone())
                    .chain(
                        fs::read_dir(&staging)
                            .into_iter()
                            .flatten()
                            .flatten()
                            .map(|e| e.path()),
                    )
                    .find(|dir| dir.join(WINDOWS_EXE).is_file())
                    .ok_or_else(|| format!("the archive holds no {WINDOWS_EXE}"))
            }
        }
    }

    /// Swap the staged copy in. The running process keeps the old files open, which every
    /// platform allows for a renamed file.
    fn apply(&self, staged: &Path) -> Result<(), String> {
        match self {
            Install::AppImage(image) => fs::rename(staged, image).map_err(|e| e.to_string()),
            Install::Bundle(bundle) => {
                let old = dot_sibling(bundle, ".old");
                let _ = fs::remove_dir_all(&old);
                fs::rename(bundle, &old).map_err(|e| e.to_string())?;

                fs::rename(staged, bundle).map_err(|e| {
                    let _ = fs::rename(&old, bundle);
                    e.to_string()
                })
            }
            Install::Folder(dir) => {
                let moved = move_into(staged, dir);
                let _ = fs::remove_dir_all(self.staging());
                moved
            }
        }
    }

    /// What an earlier run left behind: a replaced copy, or a staged one it never applied
    /// (that is downloaded again rather than trusted).
    fn clean_up(&self) {
        let _ = fs::remove_dir_all(data_dir().join("update"));

        match self {
            Install::AppImage(_) => {
                let staging = self.staging();
                let _ = fs::remove_file(staging.with_extension("part"));
                let _ = fs::remove_file(staging);
            }
            Install::Bundle(bundle) => {
                let _ = fs::remove_dir_all(self.staging());
                let _ = fs::remove_dir_all(dot_sibling(bundle, ".old"));
            }
            Install::Folder(dir) => {
                let _ = fs::remove_dir_all(self.staging());
                remove_old(dir);
            }
        }
    }

    /// Start the (updated) app once this process has exited, so the two never hold the
    /// library mirror or the remote-play port at the same time.
    fn relaunch(&self) {
        let pid = std::process::id().to_string();

        let mut command = match self {
            Install::Folder(dir) => {
                let exe = dir.join(WINDOWS_EXE).to_string_lossy().replace('\'', "''");
                let mut command = Command::new("powershell");
                command.args([
                    "-NoProfile",
                    "-WindowStyle",
                    "Hidden",
                    "-Command",
                    &format!(
                        "Wait-Process -Id {pid} -ErrorAction SilentlyContinue; \
                         Start-Process -FilePath '{exe}'"
                    ),
                ]);
                command
            }
            Install::AppImage(image) => wait_then(&pid, &[image.as_os_str()]),
            Install::Bundle(bundle) => {
                wait_then(&pid, &["/usr/bin/open".as_ref(), bundle.as_os_str()])
            }
        };

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(CREATE_NO_WINDOW);
        }

        if let Err(err) = command
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
        {
            eprintln!("Could not relaunch Lumiere Player: {err}");
        }
    }
}

// "…/Lumiere Player-0.7.2-x86_64.AppImage" -> "….AppImage<suffix>"
fn sibling(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(suffix);
    path.with_file_name(name)
}

// "/Applications/Lumiere Player.app" -> "/Applications/.Lumiere Player.app<suffix>", hidden
// so Finder and Launchpad don't show a second copy while it is there.
fn dot_sibling(path: &Path, suffix: &str) -> PathBuf {
    let mut name = std::ffi::OsString::from(".");
    name.push(path.file_name().unwrap_or_default());
    name.push(suffix);
    path.with_file_name(name)
}

// Move every file under `from` to the same place under `to`, renaming what it replaces to
// "<name>.old" first: Windows refuses to overwrite a running executable or a loaded DLL, but
// lets them be renamed.
fn move_into(from: &Path, to: &Path) -> Result<(), String> {
    for entry in fs::read_dir(from).map_err(|e| e.to_string())?.flatten() {
        let source = entry.path();
        let target = to.join(entry.file_name());

        if source.is_dir() {
            fs::create_dir_all(&target).map_err(|e| e.to_string())?;
            move_into(&source, &target)?;
        } else {
            if target.exists() {
                let old = sibling(&target, ".old");
                let _ = fs::remove_file(&old);
                fs::rename(&target, &old).map_err(|e| e.to_string())?;
            }
            fs::rename(&source, &target).map_err(|e| e.to_string())?;
        }
    }

    Ok(())
}

fn remove_old(dir: &Path) {
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        let path = entry.path();

        if path.is_dir() {
            remove_old(&path);
        } else if path.extension().is_some_and(|e| e == "old") {
            let _ = fs::remove_file(path);
        }
    }
}

// `sh` waits for `pid` to exit, then becomes `program`.
fn wait_then(pid: &str, program: &[&std::ffi::OsStr]) -> Command {
    let mut command = Command::new("/bin/sh");
    command
        .args([
            "-c",
            r#"while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; shift; exec "$@""#,
            "sh",
            pid,
        ])
        .args(program);
    command
}

fn run(command: &mut Command) -> Result<(), String> {
    let output = command
        .stdin(Stdio::null())
        .output()
        .map_err(|e| e.to_string())?;

    if output.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).trim().to_string())
    }
}

/// "0.7.10" > "0.7.9". Anything after a part's leading digits ("1-beta") is ignored.
fn is_newer(candidate: &str, current: &str) -> bool {
    let parts = |version: &str| -> Vec<u64> {
        version
            .trim()
            .trim_start_matches('v')
            .split('.')
            .map(|part| {
                let digits: String = part.chars().take_while(char::is_ascii_digit).collect();
                digits.parse().unwrap_or(0)
            })
            .collect()
    };

    let (mut a, mut b) = (parts(candidate), parts(current));
    let len = a.len().max(b.len());
    a.resize(len, 0);
    b.resize(len, 0);
    a > b
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout(TIMEOUT)
        .user_agent(concat!("LumierePlayer/", env!("CARGO_PKG_VERSION")))
        .build()
}

#[derive(Clone, Debug)]
struct Asset {
    name: String,
    url: String,
    /// "sha256:<hex>", which GitHub records for every uploaded asset.
    digest: Option<String>,
}

#[derive(Clone, Debug)]
struct Release {
    version: String,
    page: String,
    asset: Option<Asset>,
}

enum Lookup {
    UpToDate,
    /// The API is ahead, but no release is published for it (yet): drafts don't show.
    Unpublished(String),
    Found(Release),
}

fn lookup(base: &str, install: Option<&Install>) -> Result<Lookup, String> {
    let url = format!("{}/api/v1/version", base.trim_end_matches('/'));
    let body: Value = agent()
        .get(&url)
        .call()
        .map_err(|e| e.to_string())?
        .into_json()
        .map_err(|e| e.to_string())?;

    let version = body["version"].as_str().unwrap_or_default().to_string();
    if version.is_empty() || !is_newer(&version, CURRENT) {
        return Ok(Lookup::UpToDate);
    }

    // Tagged "v0.7.3", or plain "0.7.3".
    let mut release = None;
    for tag in [format!("v{version}"), version.clone()] {
        let url = format!("https://api.github.com/repos/{REPO}/releases/tags/{tag}");
        match agent()
            .get(&url)
            .set("Accept", "application/vnd.github+json")
            .call()
        {
            Ok(res) => {
                release = Some(res.into_json::<Value>().map_err(|e| e.to_string())?);
                break;
            }
            Err(ureq::Error::Status(404, _)) => continue,
            Err(err) => return Err(err.to_string()),
        }
    }

    let Some(release) = release else {
        return Ok(Lookup::Unpublished(version));
    };

    let asset = install.and_then(|install| {
        let suffix = install.asset_suffix(&version);
        release["assets"]
            .as_array()?
            .iter()
            .find(|a| a["name"].as_str().is_some_and(|n| n.ends_with(&suffix)))
            .map(|a| Asset {
                name: a["name"].as_str().unwrap_or_default().to_string(),
                url: a["browser_download_url"]
                    .as_str()
                    .unwrap_or_default()
                    .to_string(),
                digest: a["digest"].as_str().map(str::to_string),
            })
    });

    Ok(Lookup::Found(Release {
        version,
        page: release["html_url"].as_str().unwrap_or_default().to_string(),
        asset,
    }))
}

fn verify(file: &Path, digest: Option<&str>) -> Result<(), String> {
    let Some(expected) = digest.and_then(|d| d.strip_prefix("sha256:")) else {
        return Ok(());
    };

    let mut source = fs::File::open(file).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 256 * 1024];

    loop {
        let read = source.read(&mut buffer).map_err(|e| e.to_string())?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }

    if format!("{:x}", hasher.finalize()).eq_ignore_ascii_case(expected) {
        Ok(())
    } else {
        Err("the download is corrupt (checksum mismatch)".to_string())
    }
}

pub struct Updater {
    status: UpdateStatus,
    store: Entity<Store>,
    install: Option<Install>,
    staged: Option<PathBuf>,
    relaunch: bool,
    /// The last version a toast announced, so the periodic check doesn't repeat it.
    announced: String,
}

impl Global for Updater {}

impl Updater {
    /// Called once at startup: clear what an earlier update left, then check now and then.
    pub fn init(store: Entity<Store>, cx: &mut App) {
        let install = Install::detect();

        cx.set_global(Updater {
            status: UpdateStatus::default(),
            store,
            install: install.clone(),
            staged: None,
            relaunch: false,
            announced: String::new(),
        });

        let cleanup = cx.background_spawn(async move {
            if let Some(install) = install {
                install.clean_up();
            }
        });

        cx.spawn(async move |cx: &mut AsyncApp| {
            cleanup.await;
            cx.background_executor().timer(FIRST_CHECK).await;

            loop {
                cx.update(|cx| Self::check(false, cx));
                cx.background_executor().timer(CHECK_INTERVAL).await;
            }
        })
        .detach();
    }

    pub fn status(cx: &App) -> UpdateStatus {
        cx.try_global::<Updater>()
            .map(|updater| updater.status.clone())
            .unwrap_or_default()
    }

    fn patch(cx: &mut App, edit: impl FnOnce(&mut Updater)) {
        edit(cx.global_mut::<Updater>());
        cx.refresh_windows();
    }

    fn toast(cx: &mut App, kind: ToastKind, message: String) {
        let store = cx.global::<Updater>().store.clone();
        store.update(cx, |store, cx| store.toast(kind, message, cx));
    }

    /// Ask the API which version is current. `announce` reports the outcome of a check the
    /// user asked for; the periodic one only speaks up about a new version, once.
    pub fn check(announce: bool, cx: &mut App) {
        let updater = cx.global::<Updater>();
        let previous = updater.status.state.clone();
        let latest = updater.status.latest.clone();
        let install = updater.install.clone();
        let base = updater.store.read(cx).settings.api_url.clone();

        match previous {
            UpdateState::Checking | UpdateState::Downloading(_) => return,
            UpdateState::Ready => {
                if announce {
                    Self::toast(cx, ToastKind::Success, Self::ready_message(&latest));
                }
                return;
            }
            _ => {}
        }

        if base.is_empty() {
            return;
        }

        Self::patch(cx, |u| u.status.state = UpdateState::Checking);

        let job = cx.background_spawn(async move { lookup(&base, install.as_ref()) });

        cx.spawn(async move |cx: &mut AsyncApp| {
            let result = job.await;

            cx.update(|cx| match result {
                // Offline is the normal state of an offline-first app; stay quiet about it
                // unless asked.
                Err(err) => {
                    Self::patch(cx, |u| u.status.state = previous);
                    if announce {
                        Self::toast(
                            cx,
                            ToastKind::Error,
                            format!("Could not check for updates: {err}"),
                        );
                    }
                }
                Ok(Lookup::UpToDate) => {
                    Self::patch(cx, |u| {
                        u.status.state = UpdateState::Idle;
                        u.status.latest.clear();
                    });
                    if announce {
                        Self::toast(
                            cx,
                            ToastKind::Success,
                            "Lumiere Player is up to date".to_string(),
                        );
                    }
                }
                Ok(Lookup::Unpublished(version)) => {
                    Self::patch(cx, |u| u.status.state = UpdateState::Idle);
                    if announce {
                        Self::toast(
                            cx,
                            ToastKind::Success,
                            format!("Lumiere Player {version} has not been released yet"),
                        );
                    }
                }
                Ok(Lookup::Found(release)) => Self::found(release, announce, cx),
            });
        })
        .detach();
    }

    fn found(release: Release, announce: bool, cx: &mut App) {
        let installable = cx.global::<Updater>().install.is_some() && release.asset.is_some();

        Self::patch(cx, |u| {
            u.status.latest = release.version.clone();
            u.status.page = release.page.clone();
            u.status.state = UpdateState::Available;
        });

        if installable {
            Self::download(release, cx);
            return;
        }

        if announce || cx.global::<Updater>().announced != release.version {
            Self::patch(cx, |u| u.announced = release.version.clone());
            Self::toast(
                cx,
                ToastKind::Success,
                format!(
                    "Lumiere Player {} is available. Download it from Preferences.",
                    release.version
                ),
            );
        }
    }

    fn ready_message(version: &str) -> String {
        format!(
            "Lumiere Player {version} will be installed when you quit. \
             Restart from Preferences to update now."
        )
    }

    /// Download the release and stage it. Called by a check; also the retry after an error.
    fn download(release: Release, cx: &mut App) {
        let updater = cx.global::<Updater>();
        let (Some(install), Some(asset)) = (updater.install.clone(), release.asset.clone()) else {
            return;
        };
        let api = updater.store.read(cx).api();

        Self::patch(cx, |u| u.status.state = UpdateState::Downloading(0.));

        let (progress, updates) = async_channel::unbounded::<f32>();

        let job = cx.background_spawn(async move {
            let target = install.download_target(&asset.name);

            api.download(&asset.url, &target, |loaded, total| {
                if total > 0 {
                    let _ = progress.try_send(loaded as f32 / total as f32);
                }
            })
            .map_err(|err| err.message())?;

            drop(progress);

            if let Err(err) = verify(&target, asset.digest.as_deref()) {
                let _ = fs::remove_file(&target);
                return Err(err);
            }

            install.stage(&target)
        });

        cx.spawn(async move |cx: &mut AsyncApp| {
            while let Ok(fraction) = updates.recv().await {
                cx.update(|cx| {
                    Self::patch(cx, |u| u.status.state = UpdateState::Downloading(fraction))
                });
            }

            let result = job.await;

            cx.update(|cx| match result {
                Ok(staged) => {
                    Self::patch(cx, |u| {
                        u.staged = Some(staged);
                        u.status.state = UpdateState::Ready;
                        u.announced = release.version.clone();
                    });
                    Self::toast(
                        cx,
                        ToastKind::Success,
                        Self::ready_message(&release.version),
                    );
                }
                Err(err) => {
                    let message = format!("Could not update Lumiere Player: {err}");
                    Self::patch(cx, |u| u.status.state = UpdateState::Error(message.clone()));
                    Self::toast(cx, ToastKind::Error, message);
                }
            });
        })
        .detach();
    }

    /// Quit, install the staged update, and start the new version.
    pub fn restart(cx: &mut App) {
        Self::patch(cx, |u| u.relaunch = true);
        cx.quit();
    }

    /// From the app's quit handler, after the library mirror is flushed.
    pub fn finish(cx: &mut App) {
        let Some(updater) = cx.try_global::<Updater>() else {
            return;
        };
        let Some(install) = updater.install.clone() else {
            return;
        };

        if let Some(staged) = &updater.staged
            && let Err(err) = install.apply(staged)
        {
            eprintln!("Could not install the Lumiere Player update: {err}");
        }

        // Comes back either way: on the new version, or the old one if the swap failed.
        if updater.relaunch {
            install.relaunch();
        }
    }

    pub fn open_release_page(cx: &mut App) {
        let page = Self::status(cx).page;
        cx.open_url(if page.is_empty() {
            "https://github.com/eldiren/lumiere_player/releases"
        } else {
            &page
        });
    }
}

#[cfg(test)]
mod tests {
    use super::is_newer;

    #[test]
    fn versions() {
        assert!(is_newer("0.7.3", "0.7.2"));
        assert!(is_newer("0.7.10", "0.7.9"));
        assert!(is_newer("v1.0", "0.9.9"));
        assert!(!is_newer("0.7.2", "0.7.2"));
        assert!(!is_newer("0.7.1", "0.7.2"));
        assert!(!is_newer("0.7", "0.7.0"));
    }
}
