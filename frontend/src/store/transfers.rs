//! Uploads and downloads, drained one at a time — the job `AppNotificationProvider.svelte`
//! and the main process's `invokeDownloadMedia` / `invokeClearDownload` shared.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};

use gpui_kit::{AppContext as _, Context};
use serde_json::json;

use super::{Store, ToastKind};
use crate::api::{ApiError, request_url};
use crate::gql;
use crate::model::{Transfer, TransferFollowUp, TransferKind, update_type};
use crate::util::{content_type_for, new_id, server_rel_path};

pub struct ActiveTransfer {
    id: String,
    loaded: Arc<AtomicU64>,
    total: Arc<AtomicU64>,
}

impl Store {
    pub(super) fn has_active_transfer(&self) -> bool {
        self.active_transfer.is_some()
    }

    /// Copy the worker's progress counters into the visible transfer.
    pub(super) fn tick_transfers(&mut self, _cx: &mut Context<Self>) -> bool {
        let Some(active) = &self.active_transfer else {
            return false;
        };

        let loaded = active.loaded.load(Ordering::Relaxed);
        let total = active.total.load(Ordering::Relaxed);

        match self.transfers.iter_mut().find(|t| t.id == active.id) {
            Some(transfer) if transfer.loaded != loaded || transfer.total != total => {
                transfer.loaded = loaded;
                transfer.total = total;
                true
            }
            _ => false,
        }
    }

    pub fn add_download(&mut self, media_id: &str, cx: &mut Context<Self>) {
        let Some(media) = self.db.get(media_id) else {
            return;
        };

        let url = media.meta_str("location");

        // Skip containers / items with no downloadable file and anything already on disk.
        if url.is_empty() || !media.local_location.is_empty() {
            return;
        }

        self.transfers.push(Transfer {
            id: new_id(),
            url,
            file: None,
            note: format!("Downloading {}", media.name),
            kind: TransferKind::Download,
            media_id: media_id.to_string(),
            follow_up: TransferFollowUp::None,
            completed: false,
            failed: false,
            total: 0,
            loaded: 0,
        });

        self.pump_transfers(cx);
    }

    /// Queue every synced item on the current screen for offline download.
    pub fn download_all(&mut self, cx: &mut Context<Self>) {
        let ids: Vec<String> = self.screen().ids.clone();

        for id in ids {
            self.add_download(&id, cx);
        }
    }

    pub fn add_upload(
        &mut self,
        file: PathBuf,
        url: String,
        follow_up: TransferFollowUp,
        cx: &mut Context<Self>,
    ) {
        let name = file
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();

        self.transfers.push(Transfer {
            id: new_id(),
            url,
            file: Some(file),
            note: format!("Uploading {name}"),
            kind: TransferKind::Upload,
            media_id: String::new(),
            follow_up,
            completed: false,
            failed: false,
            total: 0,
            loaded: 0,
        });

        self.pump_transfers(cx);
    }

    /// Upload a WebVTT file as the subtitle of `media_ids`, stored under `name` in the
    /// bucket's subtitles folder. The media's `subtitle` metadata is written once it lands.
    pub fn upload_subtitle(
        &mut self,
        file: PathBuf,
        name: String,
        media_ids: Vec<String>,
        cx: &mut Context<Self>,
    ) {
        self.query(
            gql::CREATE_SUBTITLE_URLS,
            json!({ "fileNames": [name.clone()] }),
            cx,
            move |store, result, cx| {
                let url = result
                    .ok()
                    .and_then(|d| d["createSubtitleUrls"][0].as_str().map(str::to_string));

                let Some(url) = url else {
                    store.toast(ToastKind::Error, "Could not start the subtitle upload", cx);
                    return;
                };

                // The path is bucket-relative; the API prefixes it on read.
                store.add_upload(
                    file,
                    url,
                    TransferFollowUp::Subtitle {
                        media_ids,
                        subtitle: format!("/subtitles/{name}"),
                    },
                    cx,
                );
            },
        );
    }

    pub fn remove_transfer(&mut self, id: &str, cx: &mut Context<Self>) {
        self.transfers.retain(|t| t.id != id);
        cx.notify();
    }

    /// Puts a failed transfer back in the queue.
    pub fn retry_transfer(&mut self, id: &str, cx: &mut Context<Self>) {
        if let Some(transfer) = self.transfers.iter_mut().find(|t| t.id == id) {
            transfer.failed = false;
            transfer.completed = false;
            transfer.loaded = 0;
        }

        self.pump_transfers(cx);
    }

    /// Media files dropped on the sidebar: ask the API for signed URLs, then queue the
    /// uploads. The server ingests each file once it lands in the bucket.
    pub fn upload_media_files(&mut self, files: Vec<PathBuf>, cx: &mut Context<Self>) {
        let files: Vec<PathBuf> = files
            .into_iter()
            .filter(|f| {
                matches!(
                    f.extension().and_then(|e| e.to_str()),
                    Some("mp3") | Some("mp4")
                )
            })
            .collect();

        if files.is_empty() {
            return;
        }

        let names: Vec<String> = files
            .iter()
            .filter_map(|f| f.file_name().map(|n| n.to_string_lossy().into_owned()))
            .collect();

        self.query(
            crate::gql::CREATE_MEDIA_URLS,
            json!({ "fileNames": names }),
            cx,
            move |this, result, cx| {
                let Ok(data) = result else {
                    this.toast(ToastKind::Error, "Could not start the upload", cx);
                    return;
                };

                let urls = data["createMediaUrls"]
                    .as_array()
                    .cloned()
                    .unwrap_or_default();

                for (file, url) in files.into_iter().zip(urls) {
                    if let Some(url) = url.as_str() {
                        this.add_upload(file, url.to_string(), TransferFollowUp::None, cx);
                    }
                }
            },
        );
    }

    /// Upload `file` as the cover of a media item that has no artwork yet: sign an upload
    /// under the item's `_cover` key, then point its artwork at the queued object once the
    /// file lands in the bucket.
    pub fn upload_cover(&mut self, media_id: String, file: PathBuf, cx: &mut Context<Self>) {
        let Some(ext) = file
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_lowercase())
        else {
            return;
        };

        let name = format!("{media_id}_cover.{ext}");

        self.query(
            crate::gql::CREATE_ART_URLS,
            json!({ "fileNames": [name] }),
            cx,
            move |this, result, cx| {
                let url = result
                    .ok()
                    .and_then(|data| data["createArtUrls"][0].as_str().map(str::to_string));

                let Some(url) = url else {
                    this.toast(ToastKind::Error, "Could not start the artwork upload", cx);
                    return;
                };

                this.add_upload(
                    file,
                    url,
                    TransferFollowUp::Artwork {
                        media_ids: vec![media_id],
                        art_list: vec![format!("/artwork/queue/{name}")],
                    },
                    cx,
                );
            },
        );
    }

    /// Start the next waiting transfer unless one is already running.
    pub(super) fn pump_transfers(&mut self, cx: &mut Context<Self>) {
        cx.notify();

        if self.active_transfer.is_some() {
            return;
        }

        let Some(transfer) = self
            .transfers
            .iter()
            .find(|t| !t.completed && !t.failed)
            .cloned()
        else {
            return;
        };

        let loaded = Arc::new(AtomicU64::new(0));
        let total = Arc::new(AtomicU64::new(0));

        self.active_transfer = Some(ActiveTransfer {
            id: transfer.id.clone(),
            loaded: loaded.clone(),
            total: total.clone(),
        });

        let api = self.api.clone();
        let progress = move |done: u64, of: u64| {
            loaded.store(done, Ordering::Relaxed);
            total.store(of, Ordering::Relaxed);
        };

        let job = match transfer.kind {
            TransferKind::Upload => {
                let Some(file) = transfer.file.clone() else {
                    self.finish_transfer(&transfer.id, Err(ApiError::Unreachable), None, cx);
                    return;
                };

                let url = transfer.url.clone();

                cx.background_spawn(async move {
                    api.upload(&url, &file, content_type_for(&file), progress)
                        .map(|_| None)
                })
            }
            TransferKind::Download => {
                let root = self.settings.media_dir.clone();

                if root.is_empty() {
                    self.toast(
                        ToastKind::Error,
                        "Set the local media directory in Preferences first",
                        cx,
                    );
                    self.finish_transfer(&transfer.id, Err(ApiError::Unreachable), None, cx);
                    return;
                }

                // `location` is the relative path used for the on-disk target; the same
                // helper resolves it at play time, so the two always agree.
                let location = server_rel_path(
                    &transfer.url,
                    &self.settings.storage_prefix,
                    &self.settings.storage_url,
                );
                let target = Path::new(&root).join(location);
                let url = request_url(&transfer.url);

                cx.background_spawn(async move {
                    api.download(&url, &target, progress)
                        .map(|_| Some(target.to_string_lossy().into_owned()))
                })
            }
        };

        let id = transfer.id.clone();

        cx.spawn(async move |this, cx| {
            let result = job.await;

            this.update(cx, |this, cx| match result {
                Ok(local_path) => this.finish_transfer(&id, Ok(()), local_path, cx),
                Err(err) => this.finish_transfer(&id, Err(err), None, cx),
            })
            .ok();
        })
        .detach();
    }

    fn finish_transfer(
        &mut self,
        id: &str,
        result: Result<(), ApiError>,
        local_path: Option<String>,
        cx: &mut Context<Self>,
    ) {
        self.active_transfer = None;

        let Some(transfer) = self.transfers.iter_mut().find(|t| t.id == id) else {
            self.pump_transfers(cx);
            return;
        };

        match result {
            Ok(()) => {
                transfer.completed = true;
                if transfer.total > 0 {
                    transfer.loaded = transfer.total;
                }

                let media_id = transfer.media_id.clone();
                let follow_up = transfer.follow_up.clone();

                // Point the media at its local copy so playback uses the file on disk.
                if let Some(path) = local_path
                    && let Some(mut media) = self.db.get(&media_id).cloned()
                {
                    media.local_location = path;
                    self.put_media(media, cx);
                }

                match follow_up {
                    TransferFollowUp::Artwork {
                        media_ids,
                        art_list,
                    } => self.update_media(
                        media_ids,
                        vec![json!({
                            "name": "artwork",
                            "edit": update_type::EDIT,
                            "value": art_list
                        })],
                        cx,
                    ),
                    // The file is in the bucket now; point the media at it. The stored path
                    // is bucket-relative — the API prefixes it with STORAGE_URL on read.
                    TransferFollowUp::Subtitle {
                        media_ids,
                        subtitle,
                    } => self.update_media(
                        media_ids,
                        vec![json!({
                            "name": "subtitle",
                            "edit": update_type::EDIT,
                            "value": subtitle
                        })],
                        cx,
                    ),
                    TransferFollowUp::None => {}
                }
            }
            // Leave `note` alone — the drawer renders the failed state, and a retry would
            // otherwise keep stacking "Failed:" onto the name.
            Err(_) => transfer.failed = true,
        }

        self.pump_transfers(cx);
    }

    /// Drop the on-disk copy and go back to streaming the item. Only clears the flag on a
    /// successful delete, so a file that can't be removed stays marked as local.
    pub fn clear_download(&mut self, media_id: &str, cx: &mut Context<Self>) {
        let Some(media) = self.db.get(media_id).cloned() else {
            return;
        };

        let root = self.settings.media_dir.clone();
        let name = media.name.clone();

        let removed = (|| -> std::io::Result<()> {
            if root.is_empty() || media.local_location.is_empty() {
                return Err(std::io::Error::other("Local media directory is not set"));
            }

            let root = Path::new(&root).canonicalize()?;
            let target = PathBuf::from(&media.local_location);

            // The path comes out of the mirror, so confirm it really is inside the local
            // media directory before deleting anything.
            let inside = target
                .parent()
                .and_then(|p| p.canonicalize().ok())
                .is_some_and(|p| p.starts_with(&root));

            if !inside {
                return Err(std::io::Error::other(
                    "Refusing to delete outside the local media directory",
                ));
            }

            // An already-missing file is fine — the point is to end up with nothing there.
            match std::fs::remove_file(&target) {
                Err(err) if err.kind() != std::io::ErrorKind::NotFound => return Err(err),
                _ => {}
            }

            // Downloads mirror the remote folder layout, so tidy up the album/artist
            // directories they leave behind. `remove_dir` fails on a non-empty directory,
            // which is the signal to stop walking up.
            let mut dir = target.parent().map(Path::to_path_buf);

            while let Some(current) = dir {
                let canonical = current.canonicalize().unwrap_or_else(|_| current.clone());

                if canonical == root
                    || !canonical.starts_with(&root)
                    || std::fs::remove_dir(&current).is_err()
                {
                    break;
                }

                dir = current.parent().map(Path::to_path_buf);
            }

            Ok(())
        })();

        match removed {
            Ok(()) => {
                let mut media = media;
                media.local_location = String::new();
                self.put_media(media, cx);
            }
            Err(_) => self.toast(
                ToastKind::Error,
                format!("Could not clear the download for {name}"),
                cx,
            ),
        }
    }
}
