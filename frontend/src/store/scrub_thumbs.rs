//! Video stills for the seek bar's hover preview (`hover-spec.md`). The track is cut into
//! buckets of a few seconds and each bucket is decoded at most once. One worker thread per
//! source fetches whichever bucket was asked for last, abandoning one the pointer has since
//! left; until it lands the preview shows the nearest still already decoded. A file on disk
//! also gets a coarse grid decoded up front, so a first hover anywhere has something to show;
//! a remote source, where each still is a network round trip, starts from the frame playing.

use std::collections::{BTreeMap, HashSet, VecDeque};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use gpui_kit::{AppContext as _, Context, RenderImage, Task};
use smallvec::smallvec;

use super::Store;
use crate::model::media_type;
use crate::player::VideoFrame;
use crate::player::thumbs::{self, Grab, Grabber, Running};

// Decoded on-demand stills kept in memory at once. The grid is extra, and never evicted.
const MEMORY_BUDGET: usize = 24 * 1024 * 1024;
const GRID_FRAMES: f64 = 100.;
// A fetch from a file on disk for a spot the pointer has since left is killed once it has
// run this long. A remote one is a network round trip or more, so killing it would throw
// that away every time the pointer moves and never show anything.
const STALE_AFTER: Duration = Duration::from_millis(150);
// Fetches failing in a row before the preview gives up on the source.
const MAX_FAILURES: u32 = 3;

/// What the seek bar's hover preview shows.
pub enum ScrubPreview {
    /// No still is coming: audio, or a source that cannot be decoded. Text tooltip only.
    Unavailable,
    /// A still is being decoded and there is nothing nearby to show meanwhile.
    Pending,
    /// The still for the hovered spot, or the nearest one while that is decoded.
    Frame(Arc<RenderImage>),
}

struct Still {
    image: Arc<RenderImage>,
    weight: usize,
    // From the grid pass: lower resolution, and kept for the life of the source.
    grid: bool,
}

#[derive(Default)]
pub(super) struct ScrubThumbs {
    media_id: String,
    source: String,
    is_file: bool,
    // Seconds per bucket, and the pixel widths stills are decoded at; set when the worker
    // starts.
    bucket: f64,
    width: u32,
    stills: BTreeMap<u32, Still>,
    // Least recently used first; on-demand stills only.
    recency: VecDeque<u32>,
    bytes: usize,
    failed: HashSet<u32>,
    failures: u32,
    // The bucket last asked of the worker and not yet back, so asking again on every
    // redraw doesn't fetch it twice.
    requested: Option<u32>,
    worker: Option<Worker>,
}

struct Shared {
    // The bucket to fetch next; the latest request replaces any not yet started.
    wanted: Mutex<Option<u32>>,
    wake: Condvar,
    // The bucket being fetched, and since when.
    fetching: Mutex<Option<(u32, Instant)>>,
    running: Running,
    grid_running: Running,
    stopped: AtomicBool,
}

struct Worker {
    shared: Arc<Shared>,
    // For stills that come from elsewhere: the frame playing.
    events: async_channel::Sender<Event>,
    _task: Task<()>,
}

impl Drop for Worker {
    fn drop(&mut self) {
        let shared = &self.shared;
        shared.stopped.store(true, Ordering::SeqCst);
        shared.wake.notify_all();

        shared.running.cancel();
        shared.grid_running.cancel();
    }
}

enum Event {
    Still {
        bucket: u32,
        image: image::RgbaImage,
        grid: bool,
    },
    Failed(u32),
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

// Fetch the requested buckets one at a time until stopped.
fn work(
    shared: Arc<Shared>,
    mut grabber: Grabber,
    bucket: f64,
    duration: f64,
    events: async_channel::Sender<Event>,
) {
    loop {
        let wanted = {
            let mut wanted = lock(&shared.wanted);
            loop {
                if shared.stopped.load(Ordering::SeqCst) {
                    return;
                }
                if let Some(next) = wanted.take() {
                    break next;
                }
                wanted = shared
                    .wake
                    .wait(wanted)
                    .unwrap_or_else(|poisoned| poisoned.into_inner());
            }
        };

        *lock(&shared.fetching) = Some((wanted, Instant::now()));

        // The start of the bucket, so the still is never ahead of the time shown with it,
        // short of the very end where there may be no frame.
        let seconds = (wanted as f64 * bucket).min((duration - 1.0).max(0.0));
        let grab = grabber.frame_at(seconds, bucket, &shared.running);

        *lock(&shared.fetching) = None;

        let event = match grab {
            Grab::Frame(image) => Event::Still {
                bucket: wanted,
                image,
                grid: false,
            },
            Grab::Cancelled => continue,
            Grab::Failed => Event::Failed(wanted),
        };

        if events.send_blocking(event).is_err() {
            return;
        }
    }
}

// Decode the grid, standing aside whenever the worker is fetching what the pointer is on.
fn grid(
    shared: Arc<Shared>,
    source: String,
    width: u32,
    bucket: f64,
    duration: f64,
    events: async_channel::Sender<Event>,
) {
    let Some(size) = thumbs::thumb_size(&source, width) else {
        return;
    };
    let interval = (duration / GRID_FRAMES).max(bucket).round().max(1.0) as u32;

    thumbs::keyframes(
        &source,
        interval,
        size,
        &shared.grid_running,
        |index, image| {
            // The decoder blocks on the pipe meanwhile, so it pauses too.
            while lock(&shared.fetching).is_some() && !shared.stopped.load(Ordering::SeqCst) {
                std::thread::sleep(Duration::from_millis(20));
            }

            let seconds = index as f64 * interval as f64;
            !shared.stopped.load(Ordering::SeqCst)
                && events
                    .send_blocking(Event::Still {
                        bucket: (seconds / bucket) as u32,
                        image,
                        grid: true,
                    })
                    .is_ok()
        },
    );
}

impl ScrubThumbs {
    fn bucket_of(&self, seconds: f64) -> u32 {
        (seconds.max(0.0) / self.bucket) as u32
    }

    fn touch(&mut self, bucket: u32) {
        if self.recency.back() != Some(&bucket) {
            self.recency.retain(|b| *b != bucket);
            self.recency.push_back(bucket);
        }
    }

    // The closest still to `bucket` on either side.
    fn nearest(&self, bucket: u32) -> Option<Arc<RenderImage>> {
        let before = self.stills.range(..=bucket).next_back();
        let after = self.stills.range(bucket..).next();

        match (before, after) {
            (Some((b, before)), Some((a, after))) => Some(if bucket - b <= a - bucket {
                before
            } else {
                after
            }),
            (one, other) => one.or(other).map(|(_, still)| still),
        }
        .map(|still| still.image.clone())
    }

    fn request(&mut self, bucket: u32) {
        let Some(worker) = &self.worker else { return };
        let shared = &worker.shared;

        if self.requested == Some(bucket) {
            return;
        }
        self.requested = Some(bucket);

        *lock(&shared.wanted) = Some(bucket);
        shared.wake.notify_one();

        // Still decoding a spot the pointer has left: drop it for this one.
        let fetching = *lock(&shared.fetching);
        if self.is_file
            && fetching.is_some_and(|(b, since)| b != bucket && since.elapsed() > STALE_AFTER)
        {
            shared.running.cancel();
        }
    }
}

// The GPU atlas holds its own copy of every image it has drawn; release those along with
// ours. Deferred, as this can run while a window is drawing and cannot be updated.
fn release(images: Vec<Arc<RenderImage>>, cx: &mut Context<Store>) {
    if images.is_empty() {
        return;
    }

    cx.defer(move |cx| {
        for window in cx.windows() {
            let images = images.clone();
            let _ = window.update(cx, |_, window, _| {
                for image in images {
                    let _ = window.drop_image(image);
                }
            });
        }
    });
}

impl Store {
    /// Point the preview at a newly loaded source, dropping everything of the last one.
    /// Decoding waits for the first hover.
    pub(super) fn reset_scrub_thumbs(
        &mut self,
        media_id: &str,
        source: &str,
        is_file: bool,
        cx: &mut Context<Self>,
    ) {
        let old = std::mem::take(&mut self.scrub_thumbs);
        release(old.stills.into_values().map(|s| s.image).collect(), cx);

        self.scrub_thumbs.media_id = media_id.to_string();
        self.scrub_thumbs.source = source.to_string();
        self.scrub_thumbs.is_file = is_file;
    }

    /// The hover preview for `seconds` into the playing video, decoded `points` wide on a
    /// display of `scale`. Asks for the exact still when it isn't decoded yet; the store
    /// notifies once it is.
    pub fn scrub_preview(
        &mut self,
        seconds: f64,
        points: f32,
        scale: f32,
        cx: &mut Context<Self>,
    ) -> ScrubPreview {
        let duration = self.player_state.duration;
        let thumbs = &self.scrub_thumbs;

        if !self.player_state.has_source
            || duration <= 0.0
            || self.current_media.media_type != media_type::VIDEO_TRACK
            || self.current_media.id != thumbs.media_id
            || thumbs.source.is_empty()
            || thumbs.failures >= MAX_FAILURES
        {
            return ScrubPreview::Unavailable;
        }

        let width = (points * scale).round() as u32;
        if thumbs.worker.is_none() || thumbs.width != width {
            self.start_scrub_worker(width, points.round() as u32, duration, cx);
        }

        let thumbs = &mut self.scrub_thumbs;
        let bucket = thumbs.bucket_of(seconds.min(duration));

        if let Some(still) = thumbs.stills.get(&bucket)
            && !still.grid
        {
            let image = still.image.clone();
            thumbs.touch(bucket);
            return ScrubPreview::Frame(image);
        }

        if !thumbs.failed.contains(&bucket) {
            thumbs.request(bucket);
        }

        match thumbs.nearest(bucket) {
            Some(image) => ScrubPreview::Frame(image),
            None => {
                self.seed_scrub_thumbs(cx);
                ScrubPreview::Pending
            }
        }
    }

    // Nothing decoded yet: stand the frame playing in for its spot, scaled down off the main
    // thread, until stills of the source arrive. Kept like a grid still, as it is near its
    // bucket rather than at its start.
    fn seed_scrub_thumbs(&mut self, cx: &mut Context<Self>) {
        let seconds = self.player_state.current_time;
        let Some(frame) = self.video_frame() else {
            return;
        };
        let image = match frame {
            VideoFrame::Image(image) => image,
            #[cfg(target_os = "macos")]
            _ => return,
        };

        let thumbs = &mut self.scrub_thumbs;
        let Some(worker) = &thumbs.worker else { return };
        let bucket = thumbs.bucket_of(seconds);
        if thumbs.stills.contains_key(&bucket) {
            return;
        }

        let (events, width) = (worker.events.clone(), thumbs.width);
        cx.background_spawn(async move {
            let size = image.size(0);
            let (w, h) = (size.width.0 as u32, size.height.0 as u32);
            let Some(pixels) = image.as_bytes(0) else {
                return;
            };
            let Some(frame) = image::RgbaImage::from_raw(w, h, pixels.to_vec()) else {
                return;
            };

            let height = ((width as f64 * h as f64 / w.max(1) as f64).round() as u32).max(1);
            let image = image::imageops::thumbnail(&frame, width, height);
            let _ = events
                .send(Event::Still {
                    bucket,
                    image,
                    grid: true,
                })
                .await;
        })
        .detach();
    }

    fn start_scrub_worker(
        &mut self,
        width: u32,
        grid_width: u32,
        duration: f64,
        cx: &mut Context<Self>,
    ) {
        let thumbs = &mut self.scrub_thumbs;

        // A new width (the window moved to another display) makes every still the wrong size.
        let stale = std::mem::take(&mut thumbs.stills);
        thumbs.recency.clear();
        thumbs.bytes = 0;
        thumbs.failed.clear();
        thumbs.requested = None;
        thumbs.worker = None;
        release(stale.into_values().map(|s| s.image).collect(), cx);

        let thumbs = &mut self.scrub_thumbs;
        thumbs.width = width;
        thumbs.bucket = (duration / 600.0).clamp(1.0, 10.0);

        let shared = Arc::new(Shared {
            wanted: Mutex::new(None),
            wake: Condvar::new(),
            fetching: Mutex::new(None),
            running: Arc::default(),
            grid_running: Arc::default(),
            stopped: AtomicBool::new(false),
        });
        let (sender, events) = async_channel::unbounded();
        let (source, is_file, bucket) = (thumbs.source.clone(), thumbs.is_file, thumbs.bucket);

        {
            let shared = shared.clone();
            let sender = sender.clone();
            let source = source.clone();
            std::thread::spawn(move || {
                let grabber = Grabber::new(&source, is_file, width);
                work(shared, grabber, bucket, duration, sender)
            });
        }

        // Reading a whole remote file to build the grid would cost far more than it saves.
        if is_file && thumbs::can_grid() {
            let (shared, sender) = (shared.clone(), sender.clone());
            std::thread::spawn(move || grid(shared, source, grid_width, bucket, duration, sender));
        }

        let media_id = thumbs.media_id.clone();
        let task = cx.spawn(async move |this, cx| {
            while let Ok(event) = events.recv().await {
                let alive = this.update(cx, |this, cx| {
                    if this.scrub_thumbs.media_id == media_id && this.scrub_thumbs.width == width {
                        this.add_scrub_still(event, cx);
                    }
                });

                if alive.is_err() {
                    break;
                }
            }
        });

        self.scrub_thumbs.worker = Some(Worker {
            shared,
            events: sender,
            _task: task,
        });
    }

    fn add_scrub_still(&mut self, event: Event, cx: &mut Context<Self>) {
        let thumbs = &mut self.scrub_thumbs;

        let (bucket, image, grid) = match event {
            Event::Still {
                bucket,
                image,
                grid,
            } => (bucket, image, grid),
            Event::Failed(bucket) => {
                if thumbs.requested == Some(bucket) {
                    thumbs.requested = None;
                }
                thumbs.failed.insert(bucket);
                thumbs.failures += 1;
                if thumbs.failures >= MAX_FAILURES {
                    cx.notify();
                }
                return;
            }
        };

        if !grid {
            thumbs.failures = 0;
            if thumbs.requested == Some(bucket) {
                thumbs.requested = None;
            }
        }

        // An exact still replaces a grid one; a grid still never replaces anything.
        if grid && thumbs.stills.contains_key(&bucket) {
            return;
        }

        let weight = image.len();
        let still = Still {
            image: Arc::new(RenderImage::new(smallvec![image::Frame::new(image)])),
            weight,
            grid,
        };

        let mut dropped = Vec::new();

        if let Some(old) = thumbs.stills.insert(bucket, still) {
            if !old.grid {
                thumbs.bytes -= old.weight;
            }
            dropped.push(old.image);
        }

        if !grid {
            thumbs.bytes += weight;
            thumbs.touch(bucket);

            while thumbs.bytes > MEMORY_BUDGET {
                let Some(oldest) = thumbs.recency.pop_front() else {
                    break;
                };
                if let Some(old) = thumbs.stills.remove(&oldest) {
                    thumbs.bytes -= old.weight;
                    dropped.push(old.image);
                }
            }
        }

        release(dropped, cx);
        cx.notify();
    }
}
