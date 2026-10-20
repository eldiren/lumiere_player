//! Media playback. The web client leaned on a `<video>` element; natively the same job is
//! done by AVFoundation on macOS — one `AVPlayer` for audio and video, local files and
//! remote streams alike. Decoded video frames are handed to GPUI as `CVPixelBuffer`s and
//! painted through its `surface` element, so the video sits inside the normal UI tree.
//!
//! Linux and Windows use FFmpeg's libraries in-process (`libav`): a source is opened once and
//! decoded by one thread for as long as it plays, `cpal` plays the audio (and is the clock),
//! and the frames are painted through GPUI's `img` element. macOS falls back to the ffmpeg
//! backend further down for whatever AVFoundation cannot decode (VP9, Opus, AV1,
//! Matroska/WebM...): `ffmpeg` processes decoding to raw PCM and BGRA over pipes.

use std::sync::Arc;

use gpui_kit::RenderImage;

/// A decoded video frame, in whichever form the backend that made it produces.
#[derive(Clone)]
pub enum VideoFrame {
    /// An AVFoundation pixel buffer, painted through GPUI's `surface` element.
    #[cfg(target_os = "macos")]
    Surface(core_video::pixel_buffer::CVPixelBuffer),
    /// A BGRA image from the ffmpeg backend, painted through `img`.
    Image(Arc<RenderImage>),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ItemStatus {
    /// Nothing loaded, or still loading.
    Unknown,
    Ready,
    Failed,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TimeControl {
    Paused,
    /// Wants to play but is waiting on data (buffering).
    Waiting,
    Playing,
}

#[cfg(target_os = "macos")]
pub use fallback::Player;

#[cfg(not(target_os = "macos"))]
pub use libav::Player;

#[cfg(not(target_os = "macos"))]
mod libav;

/// macOS: AVFoundation first, for its hardware decoding and its handling of streams, with
/// the ffmpeg backend taking over a source AVFoundation cannot open or fully decode.
#[cfg(target_os = "macos")]
mod fallback {
    use std::collections::HashSet;
    use std::sync::mpsc::{self, Receiver, TryRecvError};

    use super::{ItemStatus, TimeControl, VideoFrame, ffmpeg, macos, mp4};
    use crate::ytdlp::media_tool;

    pub struct Player {
        native: macos::Player,
        // Only exists while it is the one playing: its output stream keeps the audio
        // device running.
        ffmpeg: Option<ffmpeg::Player>,
        source: String,
        // The audio and video tracks the source declares, read in the background.
        container_tracks: Option<Receiver<Option<usize>>>,
        container_count: Option<usize>,
        // AVFoundation got the current source going, so a later failure is a real one
        // (a network drop, say) for the usual recovery rather than a reason to switch.
        native_ready: bool,
        // Sources only ffmpeg could play, which go straight to it the next time.
        unsupported: HashSet<String>,
        volume: f32,
        muted: bool,
        rate: f32,
    }

    impl Player {
        /// Must be created — and only ever used — on the main thread.
        pub fn new() -> Self {
            Self {
                native: macos::Player::new(),
                ffmpeg: None,
                source: String::new(),
                container_tracks: None,
                container_count: None,
                native_ready: false,
                unsupported: HashSet::new(),
                volume: 1.0,
                muted: false,
                rate: 1.0,
            }
        }

        // Hand the current source to ffmpeg. False when ffmpeg isn't available (it is
        // downloaded at startup when the system has none), leaving AVFoundation's verdict.
        fn switch_to_ffmpeg(&mut self) -> bool {
            if media_tool("ffmpeg").is_none() || media_tool("ffprobe").is_none() {
                return false;
            }

            self.native.clear();

            let mut player = ffmpeg::Player::new();
            player.set_volume(self.volume);
            player.set_muted(self.muted);
            player.set_rate(self.rate, false);
            player.set_source(&self.source, true);

            self.ffmpeg = Some(player);
            true
        }

        // Whether the file declares more audio and video tracks than AVFoundation exposes,
        // having quietly dropped one it has no decoder for. `None` until the file has been
        // read.
        fn native_dropped_tracks(&mut self) -> Option<bool> {
            if let Some(receiver) = &self.container_tracks {
                match receiver.try_recv() {
                    Ok(count) => self.container_count = count,
                    Err(TryRecvError::Empty) => return None,
                    Err(TryRecvError::Disconnected) => {}
                }
                self.container_tracks = None;
            }

            Some(
                self.container_count
                    .is_some_and(|count| count > self.native.audiovisual_track_count()),
            )
        }

        pub fn set_source(&mut self, source: &str, is_file: bool) -> bool {
            self.ffmpeg = None;
            self.native_ready = false;
            self.source = source.to_string();
            self.container_count = None;

            if self.unsupported.contains(source) && self.switch_to_ffmpeg() {
                self.container_tracks = None;
                return true;
            }

            // Read off the main thread, as a remote file takes a few round trips.
            let (sender, receiver) = mpsc::channel();
            let path = source.to_string();
            std::thread::spawn(move || {
                let _ = sender.send(mp4::audiovisual_track_count(&path, is_file));
            });
            self.container_tracks = Some(receiver);

            self.native.set_source(source, is_file)
        }

        pub fn clear(&mut self) {
            self.ffmpeg = None;
            self.native_ready = false;
            self.source.clear();
            self.container_tracks = None;
            self.container_count = None;
            self.native.clear();
        }

        pub fn play(&mut self) {
            match &mut self.ffmpeg {
                Some(player) => player.play(),
                None => self.native.play(),
            }
        }

        pub fn pause(&mut self) {
            match &mut self.ffmpeg {
                Some(player) => player.pause(),
                None => self.native.pause(),
            }
        }

        pub fn seek(&mut self, seconds_from_start: f64) {
            match &mut self.ffmpeg {
                Some(player) => player.seek(seconds_from_start),
                None => self.native.seek(seconds_from_start),
            }
        }

        pub fn set_volume(&mut self, volume: f32) {
            self.volume = volume;
            match &mut self.ffmpeg {
                Some(player) => player.set_volume(volume),
                None => self.native.set_volume(volume),
            }
        }

        pub fn set_muted(&mut self, muted: bool) {
            self.muted = muted;
            match &mut self.ffmpeg {
                Some(player) => player.set_muted(muted),
                None => self.native.set_muted(muted),
            }
        }

        pub fn set_rate(&mut self, rate: f32, playing: bool) {
            self.rate = rate;
            match &mut self.ffmpeg {
                Some(player) => player.set_rate(rate, playing),
                None => self.native.set_rate(rate, playing),
            }
        }

        pub fn current_time(&self) -> f64 {
            match &self.ffmpeg {
                Some(player) => player.current_time(),
                None => self.native.current_time(),
            }
        }

        pub fn duration(&self) -> f64 {
            match &self.ffmpeg {
                Some(player) => player.duration(),
                None => self.native.duration(),
            }
        }

        /// Also where the switch happens: AVFoundation failing to open the source, or
        /// readying it with a track it has no decoder for, hands it to ffmpeg. The store
        /// sees `Unknown` meanwhile, so it is only told `Ready` by the backend that plays.
        pub fn status(&mut self) -> ItemStatus {
            if let Some(player) = &self.ffmpeg {
                let status = player.status();
                if status == ItemStatus::Ready {
                    self.unsupported.insert(self.source.clone());
                }
                return status;
            }

            let status = self.native.status();
            let unplayable = !self.native_ready
                && match status {
                    ItemStatus::Failed => true,
                    ItemStatus::Ready if !self.native.decodes_all_tracks() => true,
                    // Held back until the file's own track list is in.
                    ItemStatus::Ready => match self.native_dropped_tracks() {
                        Some(dropped) => dropped,
                        None => return ItemStatus::Unknown,
                    },
                    ItemStatus::Unknown => false,
                };

            if unplayable && !self.source.is_empty() && self.switch_to_ffmpeg() {
                return ItemStatus::Unknown;
            }

            if status == ItemStatus::Ready {
                self.native_ready = true;
            }

            status
        }

        pub fn time_control(&self) -> TimeControl {
            match &self.ffmpeg {
                Some(player) => player.time_control(),
                None => self.native.time_control(),
            }
        }

        pub fn video_frame(&mut self) -> Option<VideoFrame> {
            match &mut self.ffmpeg {
                Some(player) => player.video_frame(),
                None => self.native.video_frame(),
            }
        }

        pub fn snapshot(&mut self) -> Option<image::RgbImage> {
            match &mut self.ffmpeg {
                Some(player) => player.snapshot(),
                None => self.native.snapshot(),
            }
        }
    }
}

/// Just enough of the ISO base media (MP4/MOV) box structure to list a file's tracks, the
/// way VLC's own demuxer sees them, independently of what AVFoundation chooses to expose.
#[cfg(target_os = "macos")]
mod mp4 {
    use std::collections::HashMap;
    use std::fs::File;
    use std::io::{self, BufReader, Read, Seek, SeekFrom};
    use std::time::{Duration, Instant};

    // Boxes a file may open with; anything else is not an MP4 family file.
    const FIRST_BOXES: [&[u8; 4]; 6] = [b"ftyp", b"moov", b"mdat", b"free", b"skip", b"wide"];
    // A remote file is read in ranges this size, each fetched once.
    const BLOCK: u64 = 64 * 1024;
    // How long reading a remote file's track list may take before playback goes ahead
    // without it.
    const REMOTE_DEADLINE: Duration = Duration::from_secs(5);

    /// A remote file read through HTTP range requests, so only the boxes walked are
    /// downloaded rather than the whole file.
    struct Remote {
        url: String,
        length: u64,
        position: u64,
        blocks: HashMap<u64, Vec<u8>>,
        deadline: Instant,
    }

    impl Remote {
        // `None` when the server doesn't answer ranges, which would mean downloading it all.
        fn open(url: &str) -> Option<Self> {
            let mut remote = Self {
                url: url.to_string(),
                length: 0,
                position: 0,
                blocks: HashMap::new(),
                deadline: Instant::now() + REMOTE_DEADLINE,
            };
            let (block, length) = remote.fetch(0).ok()?;

            remote.length = length;
            remote.blocks.insert(0, block);
            Some(remote)
        }

        // One block, and the length of the whole file.
        fn fetch(&self, index: u64) -> io::Result<(Vec<u8>, u64)> {
            let remaining = self.deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Err(io::ErrorKind::TimedOut.into());
            }

            let start = index * BLOCK;
            let response = ureq::get(&self.url)
                .timeout(remaining)
                .set("Range", &format!("bytes={start}-{}", start + BLOCK - 1))
                .call()
                .map_err(io::Error::other)?;

            // Content-Range: bytes 0-65535/2275320938
            let length = response
                .header("Content-Range")
                .filter(|_| response.status() == 206)
                .and_then(|range| range.rsplit('/').next()?.parse().ok())
                .ok_or(io::ErrorKind::Unsupported)?;

            let mut block = Vec::with_capacity(BLOCK as usize);
            response
                .into_reader()
                .take(BLOCK)
                .read_to_end(&mut block)?;

            Ok((block, length))
        }
    }

    impl Read for Remote {
        fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
            if self.position >= self.length {
                return Ok(0);
            }

            let index = self.position / BLOCK;
            if !self.blocks.contains_key(&index) {
                let (block, _) = self.fetch(index)?;
                self.blocks.insert(index, block);
            }

            let block = &self.blocks[&index];
            let offset = (self.position - index * BLOCK) as usize;
            let count = buf.len().min(block.len().saturating_sub(offset));
            if count == 0 {
                return Err(io::ErrorKind::UnexpectedEof.into());
            }

            buf[..count].copy_from_slice(&block[offset..offset + count]);
            self.position += count as u64;
            Ok(count)
        }
    }

    impl Seek for Remote {
        fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
            let position = match to {
                SeekFrom::Start(position) => Some(position),
                SeekFrom::Current(offset) => self.position.checked_add_signed(offset),
                SeekFrom::End(offset) => self.length.checked_add_signed(offset),
            };

            self.position = position.ok_or(io::ErrorKind::InvalidInput)?;
            Ok(self.position)
        }
    }

    // The boxes between `start` and `end`, as (type, payload start, box end).
    fn boxes(
        file: &mut impl ReadSeek,
        start: u64,
        end: u64,
    ) -> io::Result<Vec<([u8; 4], u64, u64)>> {
        let mut found = Vec::new();
        let mut position = start;

        while position + 8 <= end {
            file.seek(SeekFrom::Start(position))?;
            let mut header = [0; 8];
            file.read_exact(&mut header)?;

            let kind: [u8; 4] = header[4..].try_into().unwrap();
            let (size, payload) = match u32::from_be_bytes(header[..4].try_into().unwrap()) {
                // The size didn't fit in 32 bits and follows as 64.
                1 => {
                    let mut large = [0; 8];
                    file.read_exact(&mut large)?;
                    (u64::from_be_bytes(large), position + 16)
                }
                // Runs to the end of its parent.
                0 => (end - position, position + 8),
                size => (size as u64, position + 8),
            };

            if size < payload - position || position + size > end {
                break;
            }

            found.push((kind, payload, position + size));
            position += size;
        }

        Ok(found)
    }

    fn child(
        file: &mut impl ReadSeek,
        (start, end): (u64, u64),
        kind: &[u8; 4],
    ) -> Option<(u64, u64)> {
        boxes(file, start, end)
            .ok()?
            .into_iter()
            .find(|(found, ..)| found == kind)
            .map(|(_, payload, end)| (payload, end))
    }

    trait ReadSeek: Read + Seek {}
    impl<T: Read + Seek> ReadSeek for T {}

    fn count_tracks(file: &mut impl ReadSeek, length: u64) -> Option<usize> {
        let top = boxes(file, 0, length).ok()?;
        if !FIRST_BOXES.contains(&&top.first()?.0) {
            return None;
        }
        let (_, start, end) = *top.iter().find(|(kind, ..)| kind == b"moov")?;

        let traks = boxes(file, start, end).ok()?;
        let count = traks
            .into_iter()
            .filter(|(kind, ..)| kind == b"trak")
            .filter(|&(_, start, end)| {
                let Some((start, _)) = child(file, (start, end), b"mdia")
                    .and_then(|mdia| child(file, mdia, b"hdlr"))
                else {
                    return false;
                };

                // Version and flags, then a predefined word, then the handler type.
                let mut handler = [0; 4];
                file.seek(SeekFrom::Start(start + 8)).is_ok()
                    && file.read_exact(&mut handler).is_ok()
                    && (&handler == b"soun" || &handler == b"vide")
            })
            .count();

        Some(count)
    }

    /// How many audio and video tracks an MP4 family file, on disk or at an http(s) URL,
    /// declares. `None` when it isn't one or cannot be read. Blocks on the network.
    pub fn audiovisual_track_count(source: &str, is_file: bool) -> Option<usize> {
        if is_file {
            let file = File::open(source).ok()?;
            let length = file.metadata().ok()?.len();
            count_tracks(&mut BufReader::new(file), length)
        } else if source.starts_with("http://") || source.starts_with("https://") {
            let mut remote = Remote::open(source)?;
            let length = remote.length;
            count_tracks(&mut remote, length)
        } else {
            None
        }
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use core_foundation::base::TCFType;
    use core_video::pixel_buffer::{CVPixelBuffer, CVPixelBufferRef, kCVPixelBufferLock_ReadOnly};
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::{AnyThread, MainThreadMarker};
    use objc2_av_foundation::{
        AVAssetImageGenerator, AVMediaTypeAudio, AVMediaTypeVideo, AVPlayer, AVPlayerItem,
        AVPlayerItemStatus, AVPlayerItemVideoOutput, AVPlayerTimeControlStatus, AVURLAsset,
    };
    use objc2_core_foundation::{CGPoint, CGRect, CGSize};
    use objc2_core_graphics::{
        CGBitmapContextCreate, CGColorSpace, CGContext, CGImage, CGImageAlphaInfo,
        CGImageByteOrderInfo,
    };
    use objc2_core_media::CMTime;
    use objc2_foundation::{NSDictionary, NSNumber, NSString, NSURL};

    use super::{ItemStatus, TimeControl, VideoFrame};

    // kCVPixelFormatType_420YpCbCr8BiPlanarFullRange ('420f') — the one format GPUI's
    // Metal renderer accepts for surfaces.
    const PIXEL_FORMAT_420F: u32 = 0x3432_3066;
    const TIMESCALE: i32 = 600;

    pub struct Player {
        player: Retained<AVPlayer>,
        output: Option<Retained<AVPlayerItemVideoOutput>>,
        frame: Option<CVPixelBuffer>,
        rate: f32,
    }

    fn seconds(time: CMTime) -> f64 {
        let seconds = unsafe { time.seconds() };
        if seconds.is_finite() { seconds } else { 0.0 }
    }

    fn time(seconds: f64) -> CMTime {
        unsafe { CMTime::with_seconds(seconds.max(0.0), TIMESCALE) }
    }

    impl Player {
        /// Must be created — and only ever used — on the main thread.
        pub fn new() -> Self {
            let mtm = MainThreadMarker::new().expect("the player lives on the main thread");
            let player = unsafe { AVPlayer::new(mtm) };

            Self {
                player,
                output: None,
                frame: None,
                rate: 1.0,
            }
        }

        fn video_output() -> Retained<AVPlayerItemVideoOutput> {
            let format: Retained<AnyObject> =
                unsafe { Retained::cast_unchecked(NSNumber::new_u32(PIXEL_FORMAT_420F)) };
            let metal: Retained<AnyObject> =
                unsafe { Retained::cast_unchecked(NSNumber::new_bool(true)) };

            // kCVPixelBufferPixelFormatTypeKey / kCVPixelBufferMetalCompatibilityKey.
            let attributes: Retained<NSDictionary<NSString, AnyObject>> =
                NSDictionary::from_retained_objects(
                    &[
                        &*NSString::from_str("PixelFormatType"),
                        &*NSString::from_str("MetalCompatibility"),
                    ],
                    &[format, metal],
                );

            unsafe {
                AVPlayerItemVideoOutput::initWithPixelBufferAttributes(
                    AVPlayerItemVideoOutput::alloc(),
                    Some(&attributes),
                )
            }
        }

        /// Load a remote URL or an absolute path on disk. Returns false when the source
        /// cannot even be expressed as a URL.
        pub fn set_source(&mut self, source: &str, is_file: bool) -> bool {
            let mtm = MainThreadMarker::new().expect("the player lives on the main thread");

            self.frame = None;
            self.output = None;

            let url = if is_file {
                Some(NSURL::fileURLWithPath(&NSString::from_str(source)))
            } else {
                NSURL::URLWithString(&NSString::from_str(source))
            };

            let Some(url) = url else {
                unsafe { self.player.replaceCurrentItemWithPlayerItem(None) };
                return false;
            };

            unsafe {
                let item = AVPlayerItem::playerItemWithURL(&url, mtm);
                let output = Self::video_output();

                item.addOutput(&output);
                self.player.replaceCurrentItemWithPlayerItem(Some(&item));
                self.output = Some(output);
            }

            true
        }

        pub fn clear(&mut self) {
            self.frame = None;
            self.output = None;
            unsafe { self.player.replaceCurrentItemWithPlayerItem(None) };
        }

        pub fn play(&mut self) {
            unsafe {
                self.player.play();
                // `play` always starts at 1x; put the chosen speed back.
                if (self.rate - 1.0).abs() > f32::EPSILON {
                    self.player.setRate(self.rate);
                }
            }
        }

        pub fn pause(&mut self) {
            unsafe { self.player.pause() };
        }

        pub fn seek(&mut self, seconds_from_start: f64) {
            let zero = time(0.0);
            unsafe {
                self.player.seekToTime_toleranceBefore_toleranceAfter(
                    time(seconds_from_start),
                    zero,
                    zero,
                );
            }
        }

        pub fn set_volume(&mut self, volume: f32) {
            unsafe { self.player.setVolume(volume.clamp(0.0, 1.0)) };
        }

        pub fn set_muted(&mut self, muted: bool) {
            unsafe { self.player.setMuted(muted) };
        }

        /// Takes effect immediately when playing, and is re-applied on the next `play`.
        pub fn set_rate(&mut self, rate: f32, playing: bool) {
            self.rate = rate;
            if playing {
                unsafe { self.player.setRate(rate) };
            }
        }

        pub fn current_time(&self) -> f64 {
            seconds(unsafe { self.player.currentTime() })
        }

        pub fn duration(&self) -> f64 {
            unsafe { self.player.currentItem() }
                .map(|item| seconds(unsafe { item.duration() }))
                .unwrap_or(0.0)
        }

        pub fn status(&self) -> ItemStatus {
            match unsafe { self.player.currentItem() }.map(|item| unsafe { item.status() }) {
                Some(AVPlayerItemStatus::ReadyToPlay) => ItemStatus::Ready,
                Some(AVPlayerItemStatus::Failed) => ItemStatus::Failed,
                _ => ItemStatus::Unknown,
            }
        }

        pub fn time_control(&self) -> TimeControl {
            match unsafe { self.player.timeControlStatus() } {
                AVPlayerTimeControlStatus::Playing => TimeControl::Playing,
                AVPlayerTimeControlStatus::WaitingToPlayAtSpecifiedRate => TimeControl::Waiting,
                _ => TimeControl::Paused,
            }
        }

        // The audio and video tracks of the current item, with whether each is playable.
        fn audiovisual_tracks(&self) -> Vec<bool> {
            let Some(item) = (unsafe { self.player.currentItem() }) else {
                return Vec::new();
            };
            let kinds = unsafe { [AVMediaTypeAudio, AVMediaTypeVideo] };

            unsafe { item.tracks() }
                .iter()
                .filter_map(|track| {
                    let asset = unsafe { track.assetTrack() }?;
                    let kind = unsafe { asset.mediaType() };

                    kinds
                        .into_iter()
                        .flatten()
                        .any(|av| kind.isEqualToString(av))
                        .then(|| unsafe { asset.isPlayable() })
                })
                .collect()
        }

        /// Whether AVFoundation can decode every audio and video track of a ready item. A
        /// file whose video it has no decoder for still readies, and plays only the audio.
        pub fn decodes_all_tracks(&self) -> bool {
            self.audiovisual_tracks().into_iter().all(|playable| playable)
        }

        /// How many audio and video tracks AVFoundation exposes. It leaves out entirely a
        /// track it does not recognise (MP3 muxed into MP4, say) rather than failing it.
        pub fn audiovisual_track_count(&self) -> usize {
            self.audiovisual_tracks().len()
        }

        /// The most recent decoded video frame, pulling a newer one if the decoder has it.
        /// `None` for audio, or before the first frame arrives.
        pub fn video_frame(&mut self) -> Option<VideoFrame> {
            self.pixel_buffer().map(VideoFrame::Surface)
        }

        fn pixel_buffer(&mut self) -> Option<CVPixelBuffer> {
            if let Some(output) = &self.output {
                unsafe {
                    let now = self.player.currentTime();

                    if output.hasNewPixelBufferForItemTime(now)
                        && let Some(buffer) = output.copyPixelBufferForItemTime_itemTimeForDisplay(
                            now,
                            std::ptr::null_mut(),
                        )
                    {
                        // Ownership of the +1 reference moves to the CoreFoundation wrapper
                        // GPUI's renderer takes.
                        let raw = Retained::into_raw(buffer) as CVPixelBufferRef;
                        self.frame = Some(CVPixelBuffer::wrap_under_create_rule(raw));
                    }
                }
            }

            self.frame.clone()
        }

        /// The frame on screen as RGB, for saving a screenshot.
        pub fn snapshot(&mut self) -> Option<image::RgbImage> {
            let frame = self.pixel_buffer()?;

            if frame.lock_base_address(kCVPixelBufferLock_ReadOnly) != 0 {
                return None;
            }

            let width = frame.get_width();
            let height = frame.get_height();
            let mut rgb = image::RgbImage::new(width as u32, height as u32);

            // The buffer is bi-planar full-range YCbCr: a luma plane, then interleaved
            // half-resolution chroma. HD material is BT.709, anything smaller BT.601.
            let (cr_r, cb_g, cr_g, cb_b) = if height >= 720 {
                (1.5748, 0.1873, 0.4681, 1.8556)
            } else {
                (1.402, 0.344_136, 0.714_136, 1.772)
            };

            unsafe {
                let luma = frame.get_base_address_of_plane(0) as *const u8;
                let chroma = frame.get_base_address_of_plane(1) as *const u8;
                let luma_stride = frame.get_bytes_per_row_of_plane(0);
                let chroma_stride = frame.get_bytes_per_row_of_plane(1);

                if !luma.is_null() && !chroma.is_null() {
                    for y in 0..height {
                        let luma_row = luma.add(y * luma_stride);
                        let chroma_row = chroma.add((y / 2) * chroma_stride);

                        for x in 0..width {
                            let luminance = *luma_row.add(x) as f32;
                            let cb = *chroma_row.add((x / 2) * 2) as f32 - 128.;
                            let cr = *chroma_row.add((x / 2) * 2 + 1) as f32 - 128.;

                            rgb.put_pixel(
                                x as u32,
                                y as u32,
                                image::Rgb([
                                    (luminance + cr_r * cr).clamp(0., 255.) as u8,
                                    (luminance - cb_g * cb - cr_g * cr).clamp(0., 255.) as u8,
                                    (luminance + cb_b * cb).clamp(0., 255.) as u8,
                                ]),
                            );
                        }
                    }
                }
            }

            frame.unlock_base_address(kCVPixelBufferLock_ReadOnly);

            Some(rgb)
        }
    }

    /// Stills from a source for the seek bar's hover preview, through AVFoundation's image
    /// generator: hardware decoding, and no process to start per frame. Not tied to the
    /// player, so it may live on (and is only ever used from) any one thread.
    pub struct Thumbnailer {
        generator: Retained<AVAssetImageGenerator>,
    }

    impl Thumbnailer {
        pub fn new(source: &str, is_file: bool, width: u32) -> Option<Self> {
            let url = if is_file {
                Some(NSURL::fileURLWithPath(&NSString::from_str(source)))
            } else {
                NSURL::URLWithString(&NSString::from_str(source))
            }?;

            unsafe {
                let asset = AVURLAsset::URLAssetWithURL_options(&url, None);
                let generator = AVAssetImageGenerator::assetImageGeneratorWithAsset(&asset);

                generator.setAppliesPreferredTrackTransform(true);
                // Fits within the box, so portrait video comes out `width` tall instead.
                generator.setMaximumSize(CGSize::new(width as f64, width as f64));

                Some(Self { generator })
            }
        }

        /// A frame from `seconds` up to `tolerance` after it, as BGRA.
        pub fn frame_at(&self, seconds: f64, tolerance: f64) -> Option<image::RgbaImage> {
            let image = unsafe {
                self.generator.setRequestedTimeToleranceBefore(time(0.0));
                self.generator
                    .setRequestedTimeToleranceAfter(time(tolerance));

                #[allow(deprecated)]
                self.generator
                    .copyCGImageAtTime_actualTime_error(time(seconds), std::ptr::null_mut())
            }
            .ok()?;

            let width = CGImage::width(Some(&image));
            let height = CGImage::height(Some(&image));
            if width == 0 || height == 0 {
                return None;
            }

            // Drawn into a buffer of a known layout: premultiplied alpha first, little
            // endian, which is BGRA in memory.
            let mut pixels = vec![0u8; width * height * 4];
            let space = CGColorSpace::new_device_rgb()?;
            let context = unsafe {
                CGBitmapContextCreate(
                    pixels.as_mut_ptr().cast(),
                    width,
                    height,
                    8,
                    width * 4,
                    Some(&space),
                    CGImageAlphaInfo::PremultipliedFirst.0 | CGImageByteOrderInfo::Order32Little.0,
                )
            }?;

            CGContext::draw_image(
                Some(&context),
                CGRect::new(
                    CGPoint::new(0., 0.),
                    CGSize::new(width as f64, height as f64),
                ),
                Some(&image),
            );
            drop(context);

            image::RgbaImage::from_raw(width as u32, height as u32, pixels)
        }
    }
}

#[cfg(target_os = "macos")]
mod ffmpeg {
    use std::collections::VecDeque;
    use std::io::Read;
    use std::path::PathBuf;
    use std::process::{Child, ChildStdout, Command, Stdio};
    use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
    use std::sync::{Arc, Condvar, Mutex, MutexGuard};
    use std::time::{Duration, Instant};

    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use gpui_kit::RenderImage;

    use super::thumbs::{Grab, Running};
    use super::{ItemStatus, TimeControl, VideoFrame};
    use crate::ytdlp::media_tool;

    // Decoded video is scaled down to fit this; anything larger only costs pipe throughput.
    const MAX_WIDTH: f64 = 1920.;
    const MAX_HEIGHT: f64 = 1080.;
    // How much decoded audio is kept ahead of the playhead.
    const AUDIO_BUFFER_SECONDS: usize = 1;
    // A frame this far behind the clock is skipped rather than shown.
    const LATE_FRAME: f64 = 0.1;
    // A stream ending this far short of its duration died instead of finishing.
    const EARLY_END: f64 = 3.0;
    // Asked of the audio device per callback. Left to itself PulseAudio (and PipeWire's
    // stand-in for it) buffers two seconds, which is how long pause, stop and seeks would
    // lag behind the sound, and how far the picture would run ahead of it.
    const AUDIO_PERIOD_SECONDS: f64 = 0.04;
    // A seek while the last one is still starting up waits for it to land rather than
    // killing it, like VLC's input thread holding seeks back while it buffers; the newest
    // target replaces any already waiting. Past this the waiting one goes ahead anyway.
    const SEEK_PATIENCE: Duration = Duration::from_secs(3);

    #[derive(Clone, Copy)]
    struct Video {
        width: u32,
        height: u32,
        fps: f64,
    }

    #[derive(Clone, Copy)]
    struct Info {
        duration: f64,
        has_audio: bool,
        video: Option<Video>,
    }

    struct State {
        source: String,
        info: Option<Info>,
        failed: bool,
        // Where the running decoders were started, in media seconds.
        base: f64,
        rate: f32,
        children: Vec<Child>,
        // Whether the audio device is the clock; otherwise the wall clock below is.
        audio_clock: bool,
        wall_elapsed: f64,
        wall_since: Option<Instant>,
        video_ended: bool,
        frame: Option<Arc<RenderImage>>,
        // When the running decoders were started, whether they have shown where they
        // started yet, and the seek waiting for that.
        started: Instant,
        landed: bool,
        pending_seek: Option<f64>,
        output: Output,
    }

    // The audio device the decoders are set up for.
    #[derive(Clone, Copy)]
    struct Output {
        has_device: bool,
        sample_rate: u32,
        channels: u16,
    }

    #[derive(Default)]
    struct AudioBuffer {
        samples: VecDeque<f32>,
        generation: u64,
        // Samples handed to the device since the decoders were started.
        played: u64,
        // Of those, how many were still waiting in the device at the last callback, and
        // when that was; what is being heard trails `played` by this much.
        queued: u64,
        queued_at: Option<Instant>,
        ended: bool,
    }

    struct Shared {
        state: Mutex<State>,
        audio: Mutex<AudioBuffer>,
        audio_space: Condvar,
        // Bumped on every load, seek and clear; decoder threads of an older one retire.
        generation: AtomicU64,
        playing: AtomicBool,
        muted: AtomicBool,
        volume: AtomicU32,
    }

    pub struct Player {
        shared: Arc<Shared>,
        // Keeps the output device open; `None` when there is no usable device.
        stream: Option<cpal::Stream>,
        sample_rate: u32,
        channels: u16,
    }

    fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
        mutex
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn command(tool: &PathBuf) -> Command {
        let mut command = Command::new(tool);
        command.stdin(Stdio::null()).stderr(Stdio::null());

        // CREATE_NO_WINDOW: no console flashing up behind the app.
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x0800_0000);
        }

        command
    }

    fn fraction(value: &str) -> f64 {
        let mut parts = value.split(['/', ':']);
        let numerator: f64 = parts.next().and_then(|n| n.parse().ok()).unwrap_or(0.0);
        let denominator: f64 = parts.next().and_then(|d| d.parse().ok()).unwrap_or(1.0);

        if denominator > 0.0 {
            numerator / denominator
        } else {
            0.0
        }
    }

    // Ask ffprobe what the source holds. `None` when it cannot be opened at all.
    fn probe(source: &str) -> Option<Info> {
        let output = command(&media_tool("ffprobe")?)
            .args(["-v", "error", "-of", "json", "-show_entries"])
            .arg(
                "format=duration:stream=codec_type,width,height,avg_frame_rate,\
                 sample_aspect_ratio:stream_disposition=attached_pic",
            )
            .arg(source)
            .output()
            .ok()?;

        let json: serde_json::Value = serde_json::from_slice(&output.stdout).ok()?;
        let streams = json["streams"].as_array()?;

        let has_audio = streams.iter().any(|stream| stream["codec_type"] == "audio");

        // Cover art embedded in an audio file shows up as a one-frame video stream.
        let video = streams
            .iter()
            .find(|stream| {
                stream["codec_type"] == "video" && stream["disposition"]["attached_pic"] != 1
            })
            .and_then(|stream| {
                let aspect = match fraction(stream["sample_aspect_ratio"].as_str().unwrap_or("")) {
                    aspect if aspect > 0.0 => aspect,
                    _ => 1.0,
                };
                let width = stream["width"].as_f64()? * aspect;
                let height = stream["height"].as_f64()?;
                let fps = fraction(stream["avg_frame_rate"].as_str().unwrap_or(""));

                if width < 2.0 || height < 2.0 {
                    return None;
                }

                let scale = (MAX_WIDTH / width).min(MAX_HEIGHT / height).min(1.0);
                // Even dimensions, as the scaler prefers.
                let even = |value: f64| ((value * scale / 2.0).round() as u32).max(1) * 2;

                Some(Video {
                    width: even(width),
                    height: even(height),
                    fps: if fps > 0.0 { fps.min(60.0) } else { 25.0 },
                })
            });

        if !has_audio && video.is_none() {
            return None;
        }

        Some(Info {
            duration: json["format"]["duration"]
                .as_str()
                .and_then(|duration| duration.parse().ok())
                .unwrap_or(0.0),
            has_audio,
            video,
        })
    }

    impl Shared {
        fn is_current(&self, generation: u64) -> bool {
            self.generation.load(Ordering::SeqCst) == generation
        }

        // Media seconds played since the decoders were started, before the rate is applied.
        fn elapsed(&self, state: &State, sample_rate: u32, channels: u16) -> f64 {
            if state.audio_clock {
                let per_second = sample_rate as f64 * channels as f64;
                let audio = lock(&self.audio);

                // The device drains what is queued in it at the sample rate.
                let drained = audio
                    .queued_at
                    .map(|at| at.elapsed().as_secs_f64() * per_second)
                    .unwrap_or(0.0)
                    .min(audio.queued as f64);
                let heard = audio.played as f64 - audio.queued as f64 + drained;

                heard.max(0.0) / per_second
            } else {
                state.wall_elapsed
                    + state
                        .wall_since
                        .map(|since| since.elapsed().as_secs_f64())
                        .unwrap_or(0.0)
            }
        }

        fn time(&self, state: &State, sample_rate: u32, channels: u16) -> f64 {
            let time = state.base + self.elapsed(state, sample_rate, channels) * state.rate as f64;

            match state.info {
                Some(info) if info.duration > 0.0 => time.min(info.duration),
                _ => time,
            }
        }

        fn ended(&self, state: &State, sample_rate: u32, channels: u16) -> bool {
            let Some(info) = state.info else { return false };

            if state.audio_clock {
                let audio = lock(&self.audio);
                audio.ended && audio.samples.is_empty()
            } else {
                state.video_ended
                    || (info.duration > 0.0
                        && self.time(state, sample_rate, channels) >= info.duration)
            }
        }
    }

    // Feed the device from the buffer. Runs on the audio thread.
    fn fill<T: cpal::SizedSample + cpal::FromSample<f32>>(
        shared: &Shared,
        output: &mut [T],
        info: &cpal::OutputCallbackInfo,
        per_second: f64,
    ) {
        let mut written = 0;

        if shared.playing.load(Ordering::Relaxed) {
            let gain = if shared.muted.load(Ordering::Relaxed) {
                0.0
            } else {
                f32::from_bits(shared.volume.load(Ordering::Relaxed))
            };

            let mut audio = lock(&shared.audio);
            written = output.len().min(audio.samples.len());

            for (slot, sample) in output.iter_mut().zip(audio.samples.drain(..written)) {
                *slot = T::from_sample(sample * gain);
            }

            audio.played += written as u64;

            // What the device still holds from before, plus what was just written.
            let timestamp = info.timestamp();
            let latency = timestamp.playback.duration_since(timestamp.callback);
            audio.queued =
                ((latency.as_secs_f64() * per_second) as u64 + written as u64).min(audio.played);
            audio.queued_at = Some(Instant::now());
            drop(audio);
            shared.audio_space.notify_one();
        }

        // Paused, or the decoder has fallen behind: silence. Paused, the clock stops where
        // the sound was cut off.
        if written == 0 {
            let mut audio = lock(&shared.audio);
            audio.queued = 0;
            audio.queued_at = None;
        }

        for slot in &mut output[written..] {
            *slot = T::from_sample(0.0f32);
        }
    }

    // The hosts to try, best first. On Linux ALSA's own default is the first sound card,
    // which is not necessarily where the desktop is sending audio; the sound server
    // (PulseAudio, or PipeWire speaking its protocol) knows the output the user picked.
    fn hosts() -> Vec<cpal::Host> {
        let mut hosts = Vec::new();

        #[cfg(target_os = "linux")]
        hosts.extend(cpal::host_from_id(cpal::HostId::PulseAudio));

        hosts.push(cpal::default_host());
        hosts
    }

    fn open_stream(shared: &Arc<Shared>) -> Option<(cpal::Stream, u32, u16)> {
        hosts()
            .into_iter()
            .find_map(|host| open_stream_on(&host, shared))
    }

    fn open_stream_on(host: &cpal::Host, shared: &Arc<Shared>) -> Option<(cpal::Stream, u32, u16)> {
        let device = host.default_output_device()?;
        let supported = device.default_output_config().ok()?;
        let format = supported.sample_format();
        let period = match *supported.buffer_size() {
            cpal::SupportedBufferSize::Range { min, max } => {
                let frames = (supported.sample_rate() as f64 * AUDIO_PERIOD_SECONDS) as u32;
                Some(frames.clamp(min, max))
            }
            cpal::SupportedBufferSize::Unknown => None,
        };
        let mut config: cpal::StreamConfig = supported.into();
        let per_second = config.sample_rate as f64 * config.channels as f64;

        let build = |config: &cpal::StreamConfig| {
            macro_rules! build {
                ($sample:ty) => {{
                    let shared = shared.clone();
                    device.build_output_stream(
                        config.clone(),
                        move |output: &mut [$sample], info: &cpal::OutputCallbackInfo| {
                            fill(&shared, output, info, per_second)
                        },
                        |_| {},
                        None,
                    )
                }};
            }

            match format {
                cpal::SampleFormat::F32 => build!(f32).ok(),
                cpal::SampleFormat::I16 => build!(i16).ok(),
                cpal::SampleFormat::U16 => build!(u16).ok(),
                cpal::SampleFormat::I32 => build!(i32).ok(),
                _ => None,
            }
        };

        // A short buffer, or the device's own when it won't take one.
        let stream = match period {
            Some(frames) => {
                let default = config.clone();
                config.buffer_size = cpal::BufferSize::Fixed(frames);
                build(&config).or_else(|| {
                    config = default;
                    build(&config)
                })
            }
            None => build(&config),
        }?;

        stream.play().ok()?;

        Some((stream, config.sample_rate, config.channels))
    }

    // Decoded PCM from ffmpeg into the buffer, holding back while the buffer is full.
    fn read_audio(
        shared: Arc<Shared>,
        mut pipe: ChildStdout,
        generation: u64,
        capacity: usize,
        // Samples the source should still yield from where decoding started, if known.
        expected: Option<f64>,
        // Whether the first samples mean the seek has landed; with video, its first frame
        // does.
        lands: bool,
    ) {
        let mut chunk = [0u8; 16 * 1024];
        let mut pending: Vec<u8> = Vec::new();
        let mut total = 0u64;

        loop {
            let read = match pipe.read(&mut chunk) {
                Ok(0) | Err(_) => break,
                Ok(read) => read,
            };

            pending.extend_from_slice(&chunk[..read]);
            let whole = pending.len() / 4 * 4;

            let mut audio = lock(&shared.audio);
            while audio.generation == generation && audio.samples.len() >= capacity {
                audio = shared
                    .audio_space
                    .wait_timeout(audio, Duration::from_millis(100))
                    .map(|(audio, _)| audio)
                    .unwrap_or_else(|poisoned| poisoned.into_inner().0);
            }

            if audio.generation != generation {
                return;
            }

            audio.samples.extend(
                pending[..whole]
                    .chunks_exact(4)
                    .map(|bytes| f32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]])),
            );
            drop(audio);

            if lands && total == 0 && whole > 0 {
                land(&shared, generation);
            }

            total += (whole / 4) as u64;
            pending.drain(..whole);
        }

        // Stopped well short of the end: the stream broke rather than finished.
        if expected.is_some_and(|expected| (total as f64) < expected)
            && shared.is_current(generation)
        {
            lock(&shared.state).failed = true;
        }

        let mut audio = lock(&shared.audio);
        if audio.generation == generation {
            audio.ended = true;
        }
    }

    // Raw BGRA frames from ffmpeg, each published once the clock reaches it.
    fn read_video(
        shared: Arc<Shared>,
        mut pipe: ChildStdout,
        generation: u64,
        video: Video,
        start: f64,
        sample_rate: u32,
        channels: u16,
    ) {
        let size = video.width as usize * video.height as usize * 4;
        let mut index = 0u64;

        loop {
            let mut pixels = vec![0u8; size];
            if pipe.read_exact(&mut pixels).is_err() {
                break;
            }

            let due = start + index as f64 / video.fps;
            let first = index == 0;
            index += 1;

            // The first frame goes up at once, so a seek while paused shows where it landed.
            let late = loop {
                if !shared.is_current(generation) {
                    return;
                }

                let (now, rate) = {
                    let state = lock(&shared.state);
                    (
                        shared.time(&state, sample_rate, channels),
                        state.rate as f64,
                    )
                };

                if first || now >= due {
                    break !first && now - due > LATE_FRAME;
                }

                let wait = ((due - now) / rate.max(0.1)).clamp(0.001, 0.02);
                std::thread::sleep(Duration::from_secs_f64(wait));
            };

            if late {
                continue;
            }

            let Some(buffer) = image::RgbaImage::from_raw(video.width, video.height, pixels) else {
                break;
            };
            let frame = Arc::new(RenderImage::new(smallvec::smallvec![image::Frame::new(
                buffer
            )]));

            let mut state = lock(&shared.state);
            if !shared.is_current(generation) {
                return;
            }
            state.frame = Some(frame);

            if first {
                Player::landed(&shared, &mut state);
            }
        }

        let mut state = lock(&shared.state);
        if shared.is_current(generation) {
            state.video_ended = true;
        }
    }

    // The decoders of `generation` have shown where they started.
    fn land(shared: &Arc<Shared>, generation: u64) {
        let mut state = lock(&shared.state);
        if shared.is_current(generation) {
            Player::landed(shared, &mut state);
        }
    }

    impl Player {
        pub fn new() -> Self {
            let shared = Arc::new(Shared {
                state: Mutex::new(State {
                    source: String::new(),
                    info: None,
                    failed: false,
                    base: 0.0,
                    rate: 1.0,
                    children: Vec::new(),
                    audio_clock: false,
                    wall_elapsed: 0.0,
                    wall_since: None,
                    video_ended: false,
                    frame: None,
                    started: Instant::now(),
                    landed: true,
                    pending_seek: None,
                    output: Output {
                        has_device: false,
                        sample_rate: 48_000,
                        channels: 2,
                    },
                }),
                audio: Mutex::default(),
                audio_space: Condvar::new(),
                generation: AtomicU64::new(0),
                playing: AtomicBool::new(false),
                muted: AtomicBool::new(false),
                volume: AtomicU32::new(1.0f32.to_bits()),
            });

            let (stream, sample_rate, channels) = match open_stream(&shared) {
                Some((stream, sample_rate, channels)) => (Some(stream), sample_rate, channels),
                None => (None, 48_000, 2),
            };

            lock(&shared.state).output = Output {
                has_device: stream.is_some(),
                sample_rate,
                channels,
            };

            Self {
                shared,
                stream,
                sample_rate,
                channels,
            }
        }

        // Stop the running decoders and invalidate their threads.
        fn stop(shared: &Shared, state: &mut State) -> u64 {
            let generation = shared.generation.fetch_add(1, Ordering::SeqCst) + 1;

            // Killed at once; reaped elsewhere so the caller (often the UI) doesn't wait.
            let mut children: Vec<Child> = state.children.drain(..).collect();
            for child in &mut children {
                let _ = child.kill();
            }
            if !children.is_empty() {
                std::thread::spawn(move || {
                    for mut child in children {
                        let _ = child.wait();
                    }
                });
            }

            let mut audio = lock(&shared.audio);
            audio.samples.clear();
            audio.generation = generation;
            audio.played = 0;
            audio.queued = 0;
            audio.queued_at = None;
            audio.ended = false;
            drop(audio);
            shared.audio_space.notify_all();

            state.video_ended = false;
            state.wall_elapsed = 0.0;
            state.wall_since = None;
            state.pending_seek = None;
            state.landed = true;

            generation
        }

        // The running decoders have shown where they started: go on to any seek that came
        // in meanwhile.
        fn landed(shared: &Arc<Shared>, state: &mut State) {
            state.landed = true;

            if let Some(position) = state.pending_seek.take() {
                let output = state.output;
                Self::start(
                    shared,
                    state,
                    position,
                    output.has_device,
                    output.sample_rate,
                    output.channels,
                );
            }
        }

        // (Re)start decoding at `position`. Used for the initial load, seeks and rate changes.
        fn start(
            shared: &Arc<Shared>,
            state: &mut State,
            position: f64,
            has_device: bool,
            sample_rate: u32,
            channels: u16,
        ) {
            let generation = Self::stop(shared, state);
            let Some(info) = state.info else { return };
            let Some(ffmpeg) = media_tool("ffmpeg") else {
                state.failed = true;
                return;
            };

            let position = match info.duration {
                duration if duration > 0.0 => position.clamp(0.0, duration),
                _ => position.max(0.0),
            };

            state.base = position;
            state.failed = false;
            state.audio_clock = info.has_audio && has_device;
            state.started = Instant::now();
            state.landed = false;

            if shared.playing.load(Ordering::SeqCst) {
                state.wall_since = Some(Instant::now());
            }

            let decoder = |arguments: &[&str]| {
                command(&ffmpeg)
                    .args([
                        "-v",
                        "error",
                        "-ss",
                        &format!("{position:.3}"),
                        "-i",
                        &state.source,
                    ])
                    .args(arguments)
                    .arg("pipe:1")
                    .stdout(Stdio::piped())
                    .spawn()
                    .ok()
                    .and_then(|mut child| child.stdout.take().map(|pipe| (child, pipe)))
            };

            let mut children = Vec::new();

            if state.audio_clock {
                let rate = sample_rate.to_string();
                let layout = channels.to_string();
                let tempo = format!("atempo={}", state.rate);
                let mut arguments = vec!["-vn", "-sn", "-f", "f32le", "-ar", &rate, "-ac", &layout];

                if (state.rate - 1.0).abs() > f32::EPSILON {
                    arguments.extend(["-af", &tempo]);
                }

                let Some((child, pipe)) = decoder(&arguments) else {
                    state.failed = true;
                    return;
                };
                children.push(child);

                let per_second = sample_rate as usize * channels as usize;
                let expected = (info.duration > 0.0).then(|| {
                    (info.duration - position - EARLY_END).max(0.0) / state.rate as f64
                        * per_second as f64
                });
                let shared = shared.clone();

                let lands = info.video.is_none();

                std::thread::spawn(move || {
                    read_audio(
                        shared,
                        pipe,
                        generation,
                        per_second * AUDIO_BUFFER_SECONDS,
                        expected,
                        lands,
                    )
                });
            }

            if let Some(video) = info.video {
                let filter = format!(
                    "fps={},scale={}:{},format=bgra",
                    video.fps, video.width, video.height
                );

                match decoder(&["-an", "-sn", "-vf", &filter, "-f", "rawvideo"]) {
                    Some((child, pipe)) => {
                        children.push(child);
                        let shared = shared.clone();

                        std::thread::spawn(move || {
                            read_video(
                                shared,
                                pipe,
                                generation,
                                video,
                                position,
                                sample_rate,
                                channels,
                            )
                        });
                    }
                    None => state.failed = !state.audio_clock,
                }
            }

            state.children = children;
        }

        /// Load a remote URL or an absolute path on disk. The source is probed off the main
        /// thread; `status` turns `Ready` (or `Failed`) once that is done.
        pub fn set_source(&mut self, source: &str, _is_file: bool) -> bool {
            let mut state = lock(&self.shared.state);
            let generation = Self::stop(&self.shared, &mut state);

            state.source = source.to_string();
            state.info = None;
            state.failed = false;
            state.base = 0.0;
            state.frame = None;
            drop(state);

            let shared = self.shared.clone();
            let source = source.to_string();
            let has_device = self.stream.is_some();
            let (sample_rate, channels) = (self.sample_rate, self.channels);

            std::thread::spawn(move || {
                let info = probe(&source);

                let mut state = lock(&shared.state);
                if !shared.is_current(generation) {
                    return;
                }

                match info {
                    Some(info) => {
                        state.info = Some(info);
                        let position = state.base;
                        Self::start(
                            &shared,
                            &mut state,
                            position,
                            has_device,
                            sample_rate,
                            channels,
                        );
                    }
                    None => state.failed = true,
                }
            });

            true
        }

        pub fn clear(&mut self) {
            let mut state = lock(&self.shared.state);
            Self::stop(&self.shared, &mut state);

            state.source.clear();
            state.info = None;
            state.failed = false;
            state.base = 0.0;
            state.frame = None;
        }

        pub fn play(&mut self) {
            let mut state = lock(&self.shared.state);

            // Played to the end (or broke off): start over from the top (or where it broke).
            if state.info.is_some() {
                if self.shared.ended(&state, self.sample_rate, self.channels) && !state.failed {
                    self.restart(&mut state, 0.0);
                } else if state.failed {
                    let position = self.shared.time(&state, self.sample_rate, self.channels);
                    self.restart(&mut state, position);
                }
            }

            if !self.shared.playing.swap(true, Ordering::SeqCst) {
                state.wall_since = Some(Instant::now());
            }
        }

        pub fn pause(&mut self) {
            let mut state = lock(&self.shared.state);

            if self.shared.playing.swap(false, Ordering::SeqCst)
                && let Some(since) = state.wall_since.take()
            {
                state.wall_elapsed += since.elapsed().as_secs_f64();
            }
        }

        fn restart(&self, state: &mut State, position: f64) {
            Self::start(
                &self.shared,
                state,
                position,
                self.stream.is_some(),
                self.sample_rate,
                self.channels,
            );
        }

        pub fn seek(&mut self, seconds_from_start: f64) {
            let mut state = lock(&self.shared.state);

            if state.info.is_some() {
                // Dragging the seek bar asks many times a second, far faster than a decoder
                // starts (seconds, for a remote source); restarting on each would never show
                // anything.
                if !state.landed && !state.failed && state.started.elapsed() < SEEK_PATIENCE {
                    state.pending_seek = Some(seconds_from_start.max(0.0));
                } else {
                    self.restart(&mut state, seconds_from_start);
                }
            } else {
                // Still probing: the decoders start from here once it is done.
                state.base = seconds_from_start.max(0.0);
            }
        }

        pub fn set_volume(&mut self, volume: f32) {
            self.shared
                .volume
                .store(volume.clamp(0.0, 1.0).to_bits(), Ordering::Relaxed);
        }

        pub fn set_muted(&mut self, muted: bool) {
            self.shared.muted.store(muted, Ordering::Relaxed);
        }

        /// The tempo is applied by the decoder, so a change restarts it at the playhead.
        pub fn set_rate(&mut self, rate: f32, _playing: bool) {
            let rate = rate.clamp(0.5, 4.0);
            let mut state = lock(&self.shared.state);

            if (state.rate - rate).abs() <= f32::EPSILON {
                return;
            }

            let position = self.shared.time(&state, self.sample_rate, self.channels);
            state.rate = rate;

            if state.info.is_some() {
                self.restart(&mut state, position);
            }
        }

        pub fn current_time(&self) -> f64 {
            let state = lock(&self.shared.state);

            if let Some(position) = state.pending_seek {
                return position;
            }

            match state.info {
                Some(info)
                    if info.duration > 0.0
                        && !state.failed
                        && self.shared.ended(&state, self.sample_rate, self.channels) =>
                {
                    info.duration
                }
                Some(_) => self.shared.time(&state, self.sample_rate, self.channels),
                None => 0.0,
            }
        }

        pub fn duration(&self) -> f64 {
            lock(&self.shared.state)
                .info
                .map(|info| info.duration)
                .unwrap_or(0.0)
        }

        pub fn status(&self) -> ItemStatus {
            let state = lock(&self.shared.state);

            if state.failed {
                ItemStatus::Failed
            } else if state.info.is_some() {
                ItemStatus::Ready
            } else {
                ItemStatus::Unknown
            }
        }

        pub fn time_control(&self) -> TimeControl {
            let state = lock(&self.shared.state);

            if !self.shared.playing.load(Ordering::SeqCst)
                || state.info.is_none()
                || state.failed
                || self.shared.ended(&state, self.sample_rate, self.channels)
            {
                TimeControl::Paused
            } else if state.audio_clock && lock(&self.shared.audio).samples.is_empty() {
                TimeControl::Waiting
            } else {
                TimeControl::Playing
            }
        }

        /// The most recent decoded video frame. `None` for audio, or before the first frame
        /// arrives.
        pub fn video_frame(&mut self) -> Option<VideoFrame> {
            lock(&self.shared.state)
                .frame
                .clone()
                .map(VideoFrame::Image)
        }

        /// The frame on screen as RGB, for saving a screenshot.
        pub fn snapshot(&mut self) -> Option<image::RgbImage> {
            let frame = lock(&self.shared.state).frame.clone()?;
            let size = frame.size(0);
            let bgra = frame.as_bytes(0)?;

            image::RgbImage::from_raw(
                size.width.0 as u32,
                size.height.0 as u32,
                bgra.chunks_exact(4)
                    .flat_map(|pixel| [pixel[2], pixel[1], pixel[0]])
                    .collect(),
            )
        }
    }

    impl Drop for Player {
        fn drop(&mut self) {
            self.clear();
        }
    }

    /// The size stills of `source` come out at when scaled to `width`, keeping the shape
    /// playback shows it in. `None` for audio, or a source ffprobe cannot open.
    pub fn thumb_size(source: &str, width: u32) -> Option<(u32, u32)> {
        let video = probe(source)?.video?;
        let width = (width / 2).max(1) * 2;
        let height = width as f64 * video.height as f64 / video.width as f64;

        Some((width, ((height / 2.0).round() as u32).max(1) * 2))
    }

    // Start ffmpeg writing BGRA frames of `size` for `source`, with its process parked in
    // `running` so another thread can kill it.
    fn spawn_stills(
        source: &str,
        input: &[&str],
        filter: &str,
        output: &[&str],
        running: &Running,
    ) -> Option<ChildStdout> {
        let mut child = command(&media_tool("ffmpeg")?)
            .args(["-v", "error"])
            .args(input)
            .args(["-i", source, "-an", "-sn", "-vf", filter])
            .args(output)
            .args(["-f", "rawvideo", "pipe:1"])
            .stdout(Stdio::piped())
            .spawn()
            .ok()?;

        let pipe = child.stdout.take();
        *lock(&running.child) = Some(child);
        pipe
    }

    // Reap the process `spawn_stills` parked. False when it was already gone, meaning
    // another thread killed it.
    fn reap(running: &Running) -> bool {
        match lock(&running.child).take() {
            Some(mut child) => {
                let _ = child.kill();
                let _ = child.wait();
                true
            }
            None => false,
        }
    }

    /// The keyframe at or before `seconds`, at `size`, as BGRA.
    pub fn frame_at(
        source: &str,
        seconds: f64,
        (width, height): (u32, u32),
        running: &Running,
    ) -> Grab {
        let filter = format!("scale={width}:{height},format=bgra");
        let Some(mut pipe) = spawn_stills(
            source,
            // Land on the keyframe rather than decode on from it to the exact time.
            &["-noaccurate_seek", "-ss", &format!("{seconds:.3}")],
            &filter,
            &["-frames:v", "1"],
            running,
        ) else {
            return Grab::Failed;
        };

        let mut pixels = vec![0u8; width as usize * height as usize * 4];
        let read = pipe.read_exact(&mut pixels);

        if !reap(running) {
            return Grab::Cancelled;
        }

        match read
            .ok()
            .and_then(|_| image::RgbaImage::from_raw(width, height, pixels))
        {
            Some(image) => Grab::Frame(image),
            None => Grab::Failed,
        }
    }

    /// A still every `interval` seconds through the whole source, decoding only keyframes,
    /// handed to `each` with its index until it returns false.
    pub fn keyframes(
        source: &str,
        interval: u32,
        (width, height): (u32, u32),
        running: &Running,
        mut each: impl FnMut(usize, image::RgbaImage) -> bool,
    ) {
        let filter = format!("fps=1/{interval},scale={width}:{height},format=bgra");
        let Some(mut pipe) = spawn_stills(source, &["-skip_frame", "nokey"], &filter, &[], running)
        else {
            return;
        };

        let size = width as usize * height as usize * 4;

        for index in 0.. {
            let mut pixels = vec![0u8; size];
            if pipe.read_exact(&mut pixels).is_err() {
                break;
            }

            let Some(image) = image::RgbaImage::from_raw(width, height, pixels) else {
                break;
            };

            if !each(index, image) {
                break;
            }
        }

        reap(running);
    }
}

/// Stills for the seek bar's hover preview, decoded apart from playback: AVFoundation's
/// image generator on macOS while it can read the source, ffmpeg otherwise; FFmpeg's
/// libraries, keeping the source open between stills, on Linux and Windows.
pub mod thumbs {
    use std::process::Child;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};

    #[cfg(target_os = "macos")]
    pub use super::ffmpeg::{keyframes, thumb_size};
    #[cfg(not(target_os = "macos"))]
    pub use super::libav::{keyframes, thumb_size};

    /// Lets another thread abandon the still being decoded, to move on to another.
    #[derive(Default)]
    pub struct Cancel {
        // Read by FFmpeg while a read blocks, aborting it.
        pub(super) flag: Arc<AtomicBool>,
        // The `ffmpeg` process decoding, where stills come from one.
        pub(super) child: Mutex<Option<Child>>,
    }

    pub type Running = Arc<Cancel>;

    impl Cancel {
        pub fn cancel(&self) {
            self.flag.store(true, Ordering::SeqCst);

            let child = self
                .child
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner())
                .take();
            if let Some(mut child) = child {
                let _ = child.kill();
                let _ = child.wait();
            }
        }

        pub(super) fn cancelled(&self) -> bool {
            self.flag.load(Ordering::SeqCst)
        }
    }

    /// Whether a coarse grid of stills can be decoded up front.
    pub fn can_grid() -> bool {
        #[cfg(target_os = "macos")]
        return crate::ytdlp::media_tool("ffmpeg").is_some()
            && crate::ytdlp::media_tool("ffprobe").is_some();

        #[cfg(not(target_os = "macos"))]
        true
    }

    pub enum Grab {
        /// BGRA pixels.
        Frame(image::RgbaImage),
        /// Another thread cancelled it.
        Cancelled,
        Failed,
    }

    /// Fetches stills of one source. Lives on the thread that uses it.
    pub struct Grabber {
        source: String,
        width: u32,
        // ffmpeg's output size, probed on first use.
        #[cfg(target_os = "macos")]
        size: Option<Option<(u32, u32)>>,
        #[cfg(target_os = "macos")]
        native: Option<super::macos::Thumbnailer>,
        // Opened on first use and kept, so the source is opened once for every still.
        #[cfg(not(target_os = "macos"))]
        thumbnailer: Option<super::libav::Thumbnailer>,
    }

    impl Grabber {
        pub fn new(source: &str, is_file: bool, width: u32) -> Self {
            #[cfg(not(target_os = "macos"))]
            let _ = is_file;

            Self {
                source: source.to_string(),
                width,
                #[cfg(target_os = "macos")]
                size: None,
                #[cfg(target_os = "macos")]
                native: super::macos::Thumbnailer::new(source, is_file, width),
                #[cfg(not(target_os = "macos"))]
                thumbnailer: None,
            }
        }

        /// The frame near `seconds`: up to `tolerance` after it from AVFoundation, the
        /// keyframe at or before it from ffmpeg. Blocks.
        #[cfg(target_os = "macos")]
        pub fn frame_at(&mut self, seconds: f64, tolerance: f64, running: &Running) -> Grab {
            if let Some(native) = &self.native {
                match native.frame_at(seconds, tolerance) {
                    Some(image) => return Grab::Frame(image),
                    // Something AVFoundation cannot read; ffmpeg from here on.
                    None => self.native = None,
                }
            }

            let (source, width) = (&self.source, self.width);
            match *self.size.get_or_insert_with(|| thumb_size(source, width)) {
                Some(size) => super::ffmpeg::frame_at(&self.source, seconds, size, running),
                None => Grab::Failed,
            }
        }

        /// The keyframe at or before `seconds`. Blocks.
        #[cfg(not(target_os = "macos"))]
        pub fn frame_at(&mut self, seconds: f64, _tolerance: f64, running: &Running) -> Grab {
            // Whatever cancelled the last still is done with.
            running.flag.store(false, Ordering::SeqCst);

            // A second go on a fresh connection when the first fails: a dropped one, say.
            for _ in 0..2 {
                if self.thumbnailer.is_none() {
                    self.thumbnailer =
                        super::libav::Thumbnailer::open(&self.source, self.width, &running.flag);
                }

                if let Some(image) = self
                    .thumbnailer
                    .as_mut()
                    .and_then(|thumbnailer| thumbnailer.frame_at(seconds))
                {
                    return Grab::Frame(image);
                }

                if running.cancelled() {
                    return Grab::Cancelled;
                }

                self.thumbnailer = None;
            }

            Grab::Failed
        }
    }
}
