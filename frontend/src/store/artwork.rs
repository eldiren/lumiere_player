//! Artwork cache. Artwork URLs are stable per media item, so the original bytes are kept on
//! disk once fetched and never re-downloaded. What the UI holds in memory is a thumbnail
//! decoded at the size it is actually drawn — a 56 pt list row never pays for a 1400 px
//! cover — and the decoded set is capped, evicting the least recently used.

use std::collections::{HashMap, HashSet, VecDeque};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::PathBuf;
use std::sync::Arc;

use gpui_kit::{AppContext as _, Context, RenderImage};
use image::{Frame, imageops::FilterType};
use smallvec::smallvec;

use super::Store;
use crate::api::{Api, request_url};
use crate::settings::cache_dir;

// Decoded pixels kept in memory at once.
const MEMORY_BUDGET: usize = 48 * 1024 * 1024;
const MAX_CONCURRENT: usize = 4;

type Key = (String, u32);

#[derive(Default)]
pub struct ArtCache {
    images: HashMap<Key, (Arc<RenderImage>, usize)>,
    // Least recently used first.
    recency: VecDeque<Key>,
    bytes: usize,
    queued: VecDeque<Key>,
    loading: HashSet<Key>,
    // A URL that failed is only attempted once per session.
    failed: HashSet<String>,
}

pub(super) fn disk_path(url: &str) -> PathBuf {
    let mut hasher = DefaultHasher::new();
    url.hash(&mut hasher);

    let dir = cache_dir().join("artwork");
    let _ = std::fs::create_dir_all(&dir);
    dir.join(format!("{:016x}", hasher.finish()))
}

fn load(api: &Api, url: &str, size: u32) -> Option<(RenderImage, usize)> {
    let bytes = if url.starts_with("http://") || url.starts_with("https://") {
        let path = disk_path(url);

        match std::fs::read(&path) {
            Ok(bytes) => bytes,
            Err(_) => {
                let bytes = api.get_bytes(&request_url(url)).ok()?;
                let _ = std::fs::write(&path, &bytes);
                bytes
            }
        }
    } else {
        // A file picked from disk that has not been uploaded yet.
        std::fs::read(url).ok()?
    };

    let decoded = image::load_from_memory(&bytes).ok()?;

    let scaled = if decoded.width() > size || decoded.height() > size {
        decoded.resize(size, size, FilterType::Triangle)
    } else {
        decoded
    };

    // GPUI's atlas wants BGRA.
    let mut pixels = scaled.into_rgba8();
    for pixel in pixels.chunks_exact_mut(4) {
        pixel.swap(0, 2);
    }

    let weight = pixels.len();

    Some((RenderImage::new(smallvec![Frame::new(pixels)]), weight))
}

impl Store {
    /// The thumbnail for `url` at up to `size` device pixels, if it is ready. Otherwise the
    /// load is queued and the store notifies when it lands; callers draw a placeholder.
    pub fn artwork(
        &mut self,
        url: &str,
        size: u32,
        cx: &mut Context<Self>,
    ) -> Option<Arc<RenderImage>> {
        if url.is_empty() {
            return None;
        }

        let key = (url.to_string(), size);

        if let Some((image, _)) = self.art.images.get(&key) {
            let image = image.clone();

            // Only reshuffle when the entry is not already the most recent.
            if self.art.recency.back() != Some(&key) {
                self.art.recency.retain(|k| k != &key);
                self.art.recency.push_back(key);
            }

            return Some(image);
        }

        if !self.art.failed.contains(url)
            && !self.art.loading.contains(&key)
            && !self.art.queued.contains(&key)
        {
            self.art.queued.push_back(key);
            self.pump_artwork(cx);
        }

        None
    }

    fn pump_artwork(&mut self, cx: &mut Context<Self>) {
        while self.art.loading.len() < MAX_CONCURRENT {
            // Newest request first: what just scrolled into view matters most.
            let Some(key) = self.art.queued.pop_back() else {
                break;
            };

            self.art.loading.insert(key.clone());

            let api = self.api.clone();
            let (url, size) = key.clone();
            let job = cx.background_spawn(async move { load(&api, &url, size) });

            cx.spawn(async move |this, cx| {
                let loaded = job.await;

                this.update(cx, |this, cx| {
                    this.art.loading.remove(&key);

                    match loaded {
                        Some((image, weight)) => {
                            this.art.bytes += weight;
                            this.art
                                .images
                                .insert(key.clone(), (Arc::new(image), weight));
                            this.art.recency.push_back(key);
                            this.evict_artwork(cx);
                        }
                        None => {
                            this.art.failed.insert(key.0);
                        }
                    }

                    this.pump_artwork(cx);
                    cx.notify();
                })
                .ok();
            })
            .detach();
        }
    }

    fn evict_artwork(&mut self, cx: &mut Context<Self>) {
        let mut dropped = Vec::new();

        while self.art.bytes > MEMORY_BUDGET {
            let Some(key) = self.art.recency.pop_front() else {
                break;
            };

            if let Some((image, weight)) = self.art.images.remove(&key) {
                self.art.bytes -= weight;
                dropped.push(image);
            }
        }

        // The GPU atlas holds its own copy of every image it has drawn; release those too.
        if !dropped.is_empty() {
            for window in cx.windows() {
                let dropped = dropped.clone();
                let _ = window.update(cx, |_, window, _| {
                    for image in dropped {
                        let _ = window.drop_image(image);
                    }
                });
            }
        }
    }
}
