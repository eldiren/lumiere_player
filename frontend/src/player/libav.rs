//! The Linux and Windows backend: FFmpeg's own libraries, in-process. One thread per source
//! opens it once and demuxes and decodes it for as long as it plays; a seek moves that
//! thread's read position rather than starting a new `ffmpeg`, which cost a process, a
//! connection and a read of the file's index every time (seconds, for a remote source).
//! The seek-bar stills work the same way, through a `Thumbnailer` that keeps its source
//! open between stills. `cpal` plays the audio and is the clock; frames are converted to
//! BGRA and painted through GPUI's `img` element.
//!
//! Video is decoded on the GPU where there is a device for it (D3D11VA on Windows; on Linux,
//! when asked, VA-API, CUDA or VDPAU), and its pictures scaled and converted there too
//! (`d3d11`, `vpp`), so what is copied back is the image to show; where the device can't
//! convert, they are copied back for swscale. What the device cannot decode, or stops
//! decoding, goes back to the CPU.

use std::collections::VecDeque;
use std::ffi::{CString, c_int, c_void};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, Once};
use std::time::{Duration, Instant};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use ffmpeg_next as av;
use gpui_kit::RenderImage;

use super::thumbs::Running;
use super::{ItemStatus, TimeControl, VideoFrame};
use av::format::stream::Disposition;
use av::{Packet, codec, decoder, filter, frame, media};

#[cfg(windows)]
mod d3d11;
mod vpp;

// Decoded video is scaled down to fit this; anything larger only costs memory and copying.
const MAX_WIDTH: f64 = 1920.;
const MAX_HEIGHT: f64 = 1080.;
// How much decoded audio is kept ahead of the playhead.
const AUDIO_BUFFER_SECONDS: usize = 1;
// Frames decoded ahead of the clock, and the most that may queue up while the audio runs
// short and the decoder keeps reading for it.
const VIDEO_AHEAD: usize = 4;
const VIDEO_MAX: usize = 12;
// A frame this far behind the clock is skipped rather than shown.
const LATE_FRAME: f64 = 0.1;
// A stream ending this far short of its duration died instead of finishing.
const EARLY_END: f64 = 3.0;
// Asked of the audio device per callback. Left to itself PulseAudio (and PipeWire's stand-in
// for it) buffers two seconds, which is how long pause, stop and seeks would lag behind the
// sound, and how far the picture would run ahead of it.
const AUDIO_PERIOD_SECONDS: f64 = 0.04;
// Packets read looking for a keyframe after a still's seek before giving up on it.
const STILL_PACKETS: usize = 500;
// Packets in a row the hardware decoder fails on before the video goes back to the CPU.
const DEVICE_ERRORS: usize = 8;

// The kinds of hardware decoding device to try, best first.
#[cfg(windows)]
const DEVICE_KINDS: &[av::ffi::AVHWDeviceType] =
    &[av::ffi::AVHWDeviceType::AV_HWDEVICE_TYPE_D3D11VA];
#[cfg(not(windows))]
const DEVICE_KINDS: &[av::ffi::AVHWDeviceType] = &[
    av::ffi::AVHWDeviceType::AV_HWDEVICE_TYPE_VAAPI,
    // NVIDIA's own driver, without the VA-API bridge.
    av::ffi::AVHWDeviceType::AV_HWDEVICE_TYPE_CUDA,
    av::ffi::AVHWDeviceType::AV_HWDEVICE_TYPE_VDPAU,
];

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

// Every frame shown is new memory: its image takes its pixels, and GPUI lets go of them once
// it has drawn it. Memory this size goes back to the system when freed and comes back as
// fresh pages, which are slow to first touch: under Windows' virtualization-based security,
// 12 ms for a 1080p image's, where copying the picture into them once touched took 2. So the
// allocator keeps a few large blocks back as they are freed and hands them out again,
// already touched, to the next allocation of the same size, as the next frame's is.
struct Recycling;

#[global_allocator]
static ALLOCATOR: Recycling = Recycling;

// Blocks of these sizes are kept (a 1080p image is 8 MB), as many as this, by address and
// size; their alignment is the system allocator's own.
const RECYCLED_SIZES: std::ops::RangeInclusive<usize> = (1 << 20)..=(16 << 20);
const RECYCLED_BLOCKS: usize = 6;
static RECYCLED: Mutex<[(usize, usize); RECYCLED_BLOCKS]> = Mutex::new([(0, 0); RECYCLED_BLOCKS]);

fn recycles(layout: std::alloc::Layout) -> bool {
    RECYCLED_SIZES.contains(&layout.size()) && layout.align() <= 16
}

fn recycled(layout: std::alloc::Layout) -> Option<*mut u8> {
    let mut blocks = lock(&RECYCLED);
    let block = blocks
        .iter_mut()
        .find(|(address, size)| *address != 0 && *size == layout.size())?;

    Some(std::mem::take(&mut block.0) as *mut u8)
}

unsafe impl std::alloc::GlobalAlloc for Recycling {
    unsafe fn alloc(&self, layout: std::alloc::Layout) -> *mut u8 {
        match recycles(layout).then(|| recycled(layout)).flatten() {
            Some(block) => block,
            None => unsafe { std::alloc::System.alloc(layout) },
        }
    }

    unsafe fn alloc_zeroed(&self, layout: std::alloc::Layout) -> *mut u8 {
        match recycles(layout).then(|| recycled(layout)).flatten() {
            Some(block) => {
                unsafe { block.write_bytes(0, layout.size()) };
                block
            }
            None => unsafe { std::alloc::System.alloc_zeroed(layout) },
        }
    }

    unsafe fn dealloc(&self, block: *mut u8, layout: std::alloc::Layout) {
        if recycles(layout) {
            let mut blocks = lock(&RECYCLED);
            // An empty place, or else one of another size: a video of another size is on,
            // and what it frees is what will be wanted.
            let place = blocks
                .iter()
                .position(|(address, _)| *address == 0)
                .or_else(|| blocks.iter().position(|(_, size)| *size != layout.size()));

            if let Some(place) = place {
                let kept = (block as usize, layout.size());
                let (old, size) = std::mem::replace(&mut blocks[place], kept);
                drop(blocks);

                if old != 0 {
                    unsafe {
                        std::alloc::System.dealloc(
                            old as *mut u8,
                            std::alloc::Layout::from_size_align_unchecked(size, 16),
                        )
                    };
                }
                return;
            }
        }

        unsafe { std::alloc::System.dealloc(block, layout) }
    }

    unsafe fn realloc(&self, block: *mut u8, layout: std::alloc::Layout, size: usize) -> *mut u8 {
        let new = unsafe { std::alloc::Layout::from_size_align_unchecked(size, layout.align()) };
        if !recycles(layout) && !recycles(new) {
            return unsafe { std::alloc::System.realloc(block, layout, size) };
        }

        // Moved, into a block that may be recycled, out of one that may be kept.
        unsafe {
            let moved = self.alloc(new);
            if !moved.is_null() {
                std::ptr::copy_nonoverlapping(block, moved, layout.size().min(size));
                self.dealloc(block, layout);
            }
            moved
        }
    }
}

fn init() {
    static INIT: Once = Once::new();

    INIT.call_once(|| {
        let _ = av::init();
        av::log::set_level(av::log::Level::Fatal);
    });
}

// FFmpeg asks this while a read blocks; true aborts it.
unsafe extern "C" fn interrupted(opaque: *mut c_void) -> c_int {
    unsafe { (*(opaque as *const AtomicBool)).load(Ordering::Relaxed) as c_int }
}

// A source opened for reading.
struct Input {
    context: av::format::context::Input,
    // Read through FFmpeg's interrupt callback, so it lives as long as the context.
    _abort: Arc<AtomicBool>,
}

impl Input {
    // Open a remote URL or a path on disk; setting `abort` gives up on any read under way.
    fn open(source: &str, abort: &Arc<AtomicBool>) -> Option<Self> {
        init();
        let path = CString::new(source).ok()?;

        let mut options = av::Dictionary::new();
        if source.contains("://") {
            // Ride out a dropped connection instead of ending early, but don't hang on a
            // stalled one (microseconds).
            options.set("reconnect", "1");
            options.set("reconnect_on_network_error", "1");
            options.set("reconnect_delay_max", "4");
            options.set("rw_timeout", "15000000");
        }

        unsafe {
            let mut context = av::ffi::avformat_alloc_context();
            if context.is_null() {
                return None;
            }

            (*context).interrupt_callback = av::ffi::AVIOInterruptCB {
                callback: Some(interrupted),
                opaque: Arc::as_ptr(abort) as *mut c_void,
            };

            let mut options = options.disown();
            // Frees the context itself when it fails.
            let opened = av::ffi::avformat_open_input(
                &mut context,
                path.as_ptr(),
                std::ptr::null(),
                &mut options,
            );
            drop(av::Dictionary::own(options));

            if opened < 0 {
                return None;
            }

            if av::ffi::avformat_find_stream_info(context, std::ptr::null_mut()) < 0 {
                av::ffi::avformat_close_input(&mut context);
                return None;
            }

            Some(Self {
                context: av::format::context::Input::wrap(context),
                _abort: abort.clone(),
            })
        }
    }

    // Where the source's timeline starts, in seconds; positions are counted from here.
    fn start(&self) -> f64 {
        match unsafe { (*self.context.as_ptr()).start_time } {
            av::ffi::AV_NOPTS_VALUE => 0.0,
            start => start as f64 / av::ffi::AV_TIME_BASE as f64,
        }
    }

    fn duration(&self) -> f64 {
        match self.context.duration() {
            duration if duration > 0 => duration as f64 / av::ffi::AV_TIME_BASE as f64,
            _ => 0.0,
        }
    }

    // The picture stream, passing over cover art (a one-frame stream in an audio file).
    fn video_stream(&self) -> Option<usize> {
        self.context
            .streams()
            .find(|stream| {
                stream.parameters().medium() == media::Type::Video
                    && !stream.disposition().contains(Disposition::ATTACHED_PIC)
            })
            .map(|stream| stream.index())
    }

    fn audio_stream(&self) -> Option<usize> {
        self.context
            .streams()
            .best(media::Type::Audio)
            .map(|stream| stream.index())
    }

    // Have the demuxer drop every other stream's packets instead of handing them over.
    fn keep_only(&mut self, wanted: &[usize]) {
        unsafe {
            let context = self.context.as_mut_ptr();
            for index in 0..(*context).nb_streams as usize {
                if !wanted.contains(&index) {
                    (**(*context).streams.add(index)).discard = av::ffi::AVDiscard::AVDISCARD_ALL;
                }
            }
        }
    }

    // Move to the keyframe at or before `seconds` (from the start of the timeline).
    fn seek(&mut self, seconds: f64, start: f64) -> bool {
        let at = ((seconds + start) * av::ffi::AV_TIME_BASE as f64) as i64;

        // Before the first keyframe there is none at or before; take the one after.
        self.context.seek(at, ..at).is_ok() || self.context.seek(at, ..).is_ok()
    }
}

fn seconds(rational: av::Rational) -> f64 {
    match rational.denominator() {
        0 => 0.0,
        denominator => rational.numerator() as f64 / denominator as f64,
    }
}

// A hardware decoding device. Every video decodes on the same one: opening one starts up
// the driver, and finding there is none tries each kind in turn.
struct Device {
    kind: av::ffi::AVHWDeviceType,
    context: *mut av::ffi::AVBufferRef,
}

// The reference is counted atomically, and FFmpeg locks the device for each decoder using it.
unsafe impl Send for Device {}
unsafe impl Sync for Device {}

impl Device {
    fn create(kind: av::ffi::AVHWDeviceType) -> Option<Self> {
        let mut context = std::ptr::null_mut();
        let created = unsafe {
            av::ffi::av_hwdevice_ctx_create(
                &mut context,
                kind,
                std::ptr::null(),
                std::ptr::null_mut(),
                0,
            )
        };

        (created >= 0).then_some(Self { kind, context })
    }

    // Whether the codec has a decoder on this kind of device. Whether the device can decode
    // the stream's profile only shows once it is tried.
    fn decodes(&self, codec: &av::Codec) -> bool {
        (0..)
            .map_while(|index| unsafe {
                av::ffi::avcodec_get_hw_config(codec.as_ptr(), index).as_ref()
            })
            .any(|config| {
                config.methods & av::ffi::AV_CODEC_HW_CONFIG_METHOD_HW_DEVICE_CTX as c_int != 0
                    && config.device_type == self.kind
            })
    }
}

impl Drop for Device {
    fn drop(&mut self) {
        unsafe { av::ffi::av_buffer_unref(&mut self.context) }
    }
}

// The device found (`Some(None)`: there is none to use); `None` until it has been looked for.
static DEVICE: Mutex<Option<Option<Arc<Device>>>> = Mutex::new(None);
static SEARCHING: AtomicBool = AtomicBool::new(false);

// The kinds of device to try: the platform's, or with `LUMIERE_PLAYER_HWDEC` set to an
// FFmpeg device name (`d3d11va`, `vaapi`, `cuda`, `vulkan`...) only that one, and to `none`
// none. On Windows they are tried unless told otherwise; on Linux, where they haven't been,
// only when asked (`auto`).
fn device_kinds() -> Vec<av::ffi::AVHWDeviceType> {
    match std::env::var("LUMIERE_PLAYER_HWDEC") {
        Ok(name) if name == "auto" => DEVICE_KINDS.to_vec(),
        Ok(name) if !name.is_empty() => CString::new(name)
            .ok()
            .map(|name| unsafe { av::ffi::av_hwdevice_find_type_by_name(name.as_ptr()) })
            .filter(|kind| *kind != av::ffi::AVHWDeviceType::AV_HWDEVICE_TYPE_NONE)
            .into_iter()
            .collect(),
        _ if cfg!(windows) => DEVICE_KINDS.to_vec(),
        _ => Vec::new(),
    }
}

// Look for a device on a thread of its own: opening one starts up the driver, which can
// take seconds (D3D11VA three, CUDA ten, on an NVIDIA card under Windows). Videos opened
// before it is found decode on the CPU.
fn find_device() {
    if lock(&DEVICE).is_some() || SEARCHING.swap(true, Ordering::SeqCst) {
        return;
    }

    std::thread::spawn(|| {
        init();
        let found = device_kinds()
            .into_iter()
            .find_map(Device::create)
            .map(Arc::new);

        *lock(&DEVICE) = Some(found);
        SEARCHING.store(false, Ordering::SeqCst);
    });
}

fn device() -> Option<Arc<Device>> {
    find_device();
    lock(&DEVICE).clone().flatten()
}

// Let go of a device that has stopped working, so the next video looks for a new one.
fn forget_device(failed: &Arc<Device>) {
    let mut device = lock(&DEVICE);

    if let Some(Some(current)) = device.as_ref()
        && Arc::ptr_eq(current, failed)
    {
        *device = None;
    }
}

// Whether a decoder, or a picture, is on a hardware device.
fn on_device(decoder: &decoder::Video) -> bool {
    unsafe { !(*decoder.as_ptr()).hw_device_ctx.is_null() }
}

fn in_device_memory(picture: &frame::Video) -> bool {
    unsafe { !(*picture.as_ptr()).hw_frames_ctx.is_null() }
}

// The codec's decoder that runs on `device`. FFmpeg's first choice may not: for AV1 that is
// dav1d, which only runs on the CPU.
fn device_decoder(id: codec::Id, device: &Device) -> Option<av::Codec> {
    let id = av::ffi::AVCodecID::from(id);
    let mut opaque = std::ptr::null_mut();

    std::iter::from_fn(|| unsafe { av::ffi::av_codec_iterate(&mut opaque).as_ref() })
        .filter(|codec| codec.id == id && unsafe { av::ffi::av_codec_is_decoder(*codec) } != 0)
        .map(|codec| unsafe { av::Codec::wrap(codec) })
        .find(|codec| device.decodes(codec))
}

// With a `device` that has a decoder for the codec, the video decodes on it; FFmpeg still
// decodes on the CPU, on this one thread, a stream the device turns down.
fn video_decoder(
    input: &Input,
    index: usize,
    threading: codec::threading::Type,
    device: Option<&Device>,
) -> Option<decoder::Video> {
    let stream = input.context.stream(index)?;
    let mut context = codec::context::Context::from_parameters(stream.parameters()).ok()?;
    let device = device.and_then(|device| Some((device, device_decoder(context.id(), device)?)));

    context.set_threading(codec::threading::Config {
        kind: threading,
        // On a device, threads only add pictures held back, and surfaces for them.
        count: if device.is_some() { 1 } else { 0 },
    });

    if let Some((device, _)) = device {
        unsafe {
            (*context.as_mut_ptr()).hw_device_ctx = av::ffi::av_buffer_ref(device.context);
        }
    }

    let mut decoder = context.decoder();
    decoder.set_packet_time_base(stream.time_base());

    match device {
        Some((_, codec)) => decoder
            .open_as(codec)
            .and_then(|opened| opened.video())
            .ok(),
        None => decoder.video().ok(),
    }
}

// The shape a video is shown in: its stored size stretched by its pixel aspect ratio.
fn display_size(decoder: &decoder::Video) -> Option<(f64, f64)> {
    let (width, height) = (decoder.width() as f64, decoder.height() as f64);
    let aspect = match seconds(decoder.aspect_ratio()) {
        aspect if aspect > 0.0 => aspect,
        _ => 1.0,
    };

    (width >= 2.0 && height >= 2.0).then_some((width * aspect, height))
}

// Even dimensions, as the scaler prefers.
fn even(value: f64) -> u32 {
    ((value / 2.0).round() as u32).max(1) * 2
}

// A swscale context spread over the CPU's cores. Conversion is most of what the decoding
// thread does, and on one core a 1080p picture takes about as long as it is on screen,
// which leaves nothing to read ahead with: the audio runs dry and the clock stalls.
// `scaling::Context` sets up its context before the thread count can be given, and runs
// it through `sws_scale`, which works on one thread whatever the count.
struct SwsContext(*mut av::ffi::SwsContext);

// Used by one thread at a time, as `scaling::Context` is.
unsafe impl Send for SwsContext {}

impl SwsContext {
    fn new(
        (format, width, height): (av::format::Pixel, u32, u32),
        (dst_width, dst_height): (u32, u32),
    ) -> Option<Self> {
        unsafe {
            let context = Self(av::ffi::sws_alloc_context());
            let sws = context.0.as_mut()?;
            sws.src_format = av::ffi::AVPixelFormat::from(format) as c_int;
            sws.src_w = width as c_int;
            sws.src_h = height as c_int;
            sws.dst_format = av::ffi::AVPixelFormat::AV_PIX_FMT_BGRA as c_int;
            sws.dst_w = dst_width as c_int;
            sws.dst_h = dst_height as c_int;
            sws.flags = av::ffi::SwsFlags::SWS_BILINEAR as _;
            sws.threads = 0;

            (av::ffi::sws_init_context(context.0, std::ptr::null_mut(), std::ptr::null_mut()) >= 0)
                .then_some(context)
        }
    }
}

impl Drop for SwsContext {
    fn drop(&mut self) {
        unsafe { av::ffi::sws_free_context(&mut self.0) }
    }
}

// Converts decoded pictures to BGRA of one size, rebuilt when the pictures change shape.
#[derive(Default)]
struct Scaler {
    context: Option<(av::format::Pixel, u32, u32, SwsContext)>,
}

impl Scaler {
    fn run(
        &mut self,
        picture: &frame::Video,
        (width, height): (u32, u32),
    ) -> Option<image::RgbaImage> {
        let key = (picture.format(), picture.width(), picture.height());

        if self
            .context
            .as_ref()
            .is_none_or(|(format, w, h, _)| (*format, *w, *h) != key)
        {
            let context = SwsContext::new(key, (width, height))?;
            set_colors(&context, picture);
            self.context = Some((key.0, key.1, key.2, context));
        }

        let (_, _, _, context) = self.context.as_mut()?;

        // Scaled straight into the image's own pixels, rows unpadded. Each frame needs new
        // memory anyway, as the image takes it; going through a frame of FFmpeg's and
        // copying out of it doubled that, and memory this size is slow to first touch (see
        // `Recycling`).
        let row = width as usize * 4;
        let size = row * height as usize;
        // Written in full by the scaler, so not zeroed first, as a recycled block would be.
        let mut pixels = Vec::<u8>::with_capacity(size);

        let scaled = unsafe {
            let mut converted = frame::Video::empty();
            let target = converted.as_mut_ptr();
            (*target).format = av::ffi::AVPixelFormat::AV_PIX_FMT_BGRA as c_int;
            (*target).width = width as c_int;
            (*target).height = height as c_int;
            (*target).data[0] = pixels.as_mut_ptr();
            (*target).linesize[0] = row as c_int;
            // Lent rather than given: swscale holds it only while it scales, and the
            // frame lets go of it before `pixels` is used.
            (*target).buf[0] = av::ffi::av_buffer_create(
                pixels.as_mut_ptr(),
                size,
                Some(borrowed),
                std::ptr::null_mut(),
                0,
            );
            if (*target).buf[0].is_null() {
                return None;
            }

            av::ffi::sws_scale_frame(context.0, target, picture.as_ptr())
        };
        if scaled < 0 {
            return None;
        }

        unsafe { pixels.set_len(size) };
        image::RgbaImage::from_raw(width, height, pixels)
    }
}

// The release callback of memory FFmpeg was only lent.
unsafe extern "C" fn borrowed(_opaque: *mut c_void, _data: *mut u8) {}

// Copies pictures decoded on a device back into memory for the scaler, into the same frame
// each time: as for the scaler's own output, fresh memory this size is slow to first touch.
#[derive(Default)]
struct Download {
    frame: Option<frame::Video>,
}

impl Download {
    fn run(&mut self, picture: &frame::Video) -> Option<&frame::Video> {
        let frame = self.frame.get_or_insert_with(frame::Video::empty);

        unsafe {
            let (target, source) = (frame.as_mut_ptr(), picture.as_ptr());

            // A picture of another size needs memory of its own.
            if ((*target).width, (*target).height) != ((*source).width, (*source).height) {
                av::ffi::av_frame_unref(target);
            }

            if av::ffi::av_hwframe_transfer_data(target, source, 0) < 0 {
                // Into fresh memory, in case it was the old frame that would not take it
                // (the stream changed bit depth).
                av::ffi::av_frame_unref(target);
                if av::ffi::av_hwframe_transfer_data(target, source, 0) < 0 {
                    return None;
                }
            }

            // What the scaler needs to get the colours right. `av_frame_copy_props` would
            // pile up each picture's side data on the one frame.
            (*target).colorspace = (*source).colorspace;
            (*target).color_range = (*source).color_range;
        }

        Some(frame)
    }
}

// Scales pictures to the size shown on the device that decoded them, and converts them to
// BGRA there where it can, so what comes back is the image to show rather than the whole
// decoded picture for swscale: D3D11's video processor, or FFmpeg's filter for the device.
enum Converter {
    #[cfg(windows)]
    D3d11(d3d11::Converter),
    Filter(vpp::Converter),
}

impl Converter {
    fn new(device: &Device) -> Option<Self> {
        #[cfg(windows)]
        if let Some(converter) = d3d11::Converter::new(device) {
            return Some(Self::D3d11(converter));
        }

        vpp::Converter::new(device).map(Self::Filter)
    }

    // The picture at `time` made into an image of `size`, with `scaler` for what the device
    // only scales. D3D11's comes out a picture later, the GPU making one while the one before
    // is read back: with it, an image ready (an earlier picture's, at its time), or
    // `Some(None)` before the first.
    fn run(
        &mut self,
        picture: &frame::Video,
        time: f64,
        size: (u32, u32),
        scaler: &mut Scaler,
    ) -> Option<Option<(f64, image::RgbaImage)>> {
        match self {
            #[cfg(windows)]
            Self::D3d11(converter) => converter.run(picture, time, size),
            Self::Filter(converter) => converter
                .run(picture, size, scaler)
                .map(|image| Some((time, image))),
        }
    }

    // The image still to come, at the end of the stream.
    fn finish(&mut self) -> Option<(f64, image::RgbaImage)> {
        match self {
            #[cfg(windows)]
            Self::D3d11(converter) => converter.finish(),
            Self::Filter(_) => None,
        }
    }

    // Forget the image to come, after a seek.
    fn clear(&mut self) {
        match self {
            #[cfg(windows)]
            Self::D3d11(converter) => converter.clear(),
            Self::Filter(_) => {}
        }
    }
}

// The image out of memory a picture was mapped or copied back into: `height` rows of BGRA,
// `pitch` bytes apart, with the alpha set where it was left undefined (`bgr0`).
fn copy_image(
    source: *const u8,
    pitch: usize,
    (width, height): (u32, u32),
    opaque: bool,
) -> Option<image::RgbaImage> {
    let row = width as usize * 4;
    if source.is_null() || pitch < row {
        return None;
    }

    let mut pixels = Vec::with_capacity(row * height as usize);
    for y in 0..height as usize {
        let line = unsafe { std::slice::from_raw_parts(source.add(y * pitch), row) };
        pixels.extend_from_slice(line);
    }
    if !opaque {
        pixels
            .as_chunks_mut::<4>()
            .0
            .iter_mut()
            .for_each(|pixel| pixel[3] = 255);
    }

    image::RgbaImage::from_raw(width, height, pixels)
}

// Tell the scaler which YUV matrix and range the picture was made with; it otherwise
// assumes standard-definition (BT.601) colours, which are off for HD.
fn set_colors(context: &SwsContext, picture: &frame::Video) {
    use av::color::{Range, Space};

    let space = match picture.color_space() {
        Space::BT709 => av::ffi::SWS_CS_ITU709,
        Space::BT2020NCL | Space::BT2020CL => av::ffi::SWS_CS_BT2020,
        Space::SMPTE240M => av::ffi::SWS_CS_SMPTE240M,
        Space::FCC => av::ffi::SWS_CS_FCC,
        Space::BT470BG | Space::SMPTE170M => av::ffi::SWS_CS_ITU601,
        // Untagged: what players assume from the size.
        _ if picture.height() >= 720 => av::ffi::SWS_CS_ITU709,
        _ => av::ffi::SWS_CS_ITU601,
    };
    let full = picture.color_range() == Range::JPEG;

    unsafe {
        av::ffi::sws_setColorspaceDetails(
            context.0,
            av::ffi::sws_getCoefficients(space as c_int),
            full as c_int,
            av::ffi::sws_getCoefficients(av::ffi::SWS_CS_DEFAULT as c_int),
            1,
            0,
            1 << 16,
            1 << 16,
        );
    }
}

/// Stills of one source for the seek bar's preview, the keyframe at or before each asked
/// time. The source stays open between stills, so each costs a seek and one decoded
/// keyframe: for a remote source one range request, not a new connection and index read.
pub struct Thumbnailer {
    input: Input,
    start: f64,
    duration: f64,
    stream: usize,
    decoder: decoder::Video,
    scaler: Scaler,
    size: (u32, u32),
}

impl Thumbnailer {
    /// `None` for audio, or a source that cannot be opened. Setting `abort` gives up on
    /// the open, or a still, under way.
    pub fn open(source: &str, width: u32, abort: &Arc<AtomicBool>) -> Option<Self> {
        let mut input = Input::open(source, abort)?;
        let stream = input.video_stream()?;
        // One keyframe at a time: frame threading would hold each back for more. On the CPU,
        // as a device's start-up and copy back would cost about what one keyframe does.
        let decoder = video_decoder(&input, stream, codec::threading::Type::Slice, None)?;
        let (display_width, display_height) = display_size(&decoder)?;

        let width = (width / 2).max(1) * 2;
        let size = (width, even(width as f64 * display_height / display_width));

        input.keep_only(&[stream]);

        Some(Self {
            start: input.start(),
            duration: input.duration(),
            input,
            stream,
            decoder,
            scaler: Scaler::default(),
            size,
        })
    }

    pub fn size(&self) -> (u32, u32) {
        self.size
    }

    /// The keyframe at or before `seconds`, as BGRA. Blocks.
    pub fn frame_at(&mut self, seconds: f64) -> Option<image::RgbaImage> {
        if !self.input.seek(seconds, self.start) {
            return None;
        }
        self.decoder.flush();

        let mut packet = Packet::empty();
        for _ in 0..STILL_PACKETS {
            packet.read(&mut self.input.context).ok()?;

            if packet.stream() != self.stream || !packet.is_key() {
                continue;
            }

            // A keyframe decodes on its own; end the stream there so it comes out at once
            // rather than after the frames a decoder holds back to reorder.
            let _ = self.decoder.send_packet(&packet);
            let _ = self.decoder.send_eof();
            let mut picture = frame::Video::empty();
            let decoded = self.decoder.receive_frame(&mut picture);
            self.decoder.flush();

            return match decoded {
                Ok(()) => self.scaler.run(&picture, self.size),
                Err(_) => None,
            };
        }

        None
    }
}

/// The size stills of `source` come out at when scaled to `width`, keeping the shape
/// playback shows it in. `None` for audio, or a source that cannot be opened.
pub fn thumb_size(source: &str, width: u32) -> Option<(u32, u32)> {
    Thumbnailer::open(source, width, &Arc::default()).map(|thumbnailer| thumbnailer.size())
}

/// A still every `interval` seconds through the whole source, keyframes only, handed to
/// `each` with its index until it returns false.
pub fn keyframes(
    source: &str,
    interval: u32,
    (width, _): (u32, u32),
    running: &Running,
    mut each: impl FnMut(usize, image::RgbaImage) -> bool,
) {
    let Some(mut thumbnailer) = Thumbnailer::open(source, width, &running.flag) else {
        return;
    };
    let interval = interval.max(1) as f64;

    for index in 0.. {
        let seconds = index as f64 * interval;
        if seconds >= thumbnailer.duration || running.cancelled() {
            break;
        }

        if let Some(image) = thumbnailer.frame_at(seconds)
            && !each(index, image)
        {
            break;
        }
    }
}

#[derive(Clone, Copy)]
struct Info {
    duration: f64,
}

// The audio device the decoders are set up for.
#[derive(Clone, Copy)]
struct Output {
    has_device: bool,
    sample_rate: u32,
    channels: u16,
}

// A decoded frame waiting for its time.
struct Picture {
    time: f64,
    image: Arc<RenderImage>,
}

struct State {
    source: String,
    info: Option<Info>,
    failed: bool,
    // Where the clock was last set, in media seconds.
    base: f64,
    rate: f32,
    // Whether the audio device is the clock; otherwise the wall clock below is.
    audio_clock: bool,
    wall_elapsed: f64,
    wall_since: Option<Instant>,
    // Frames decoded ahead of the clock, and the one on screen.
    pictures: VecDeque<Picture>,
    frame: Option<Arc<RenderImage>>,
    // Show the next frame decoded whatever its time: the one a seek landed on.
    show_next: bool,
    // The decoding thread has reached the end of the source (or broken off: `failed`).
    decoded_all: bool,
    // A seek for the decoding thread; the newest replaces any it has not got to yet, so
    // dragging the seek bar never queues up work.
    seek: Option<f64>,
    output: Output,
    // Stops the current decoding thread and aborts its reads.
    abort: Arc<AtomicBool>,
}

#[derive(Default)]
struct AudioBuffer {
    samples: VecDeque<f32>,
    generation: u64,
    // Samples handed to the device since the clock was last set.
    played: u64,
    // Of those, how many were still waiting in the device at the last callback, and
    // when that was; what is being heard trails `played` by this much.
    queued: u64,
    queued_at: Option<Instant>,
    // The furthest the clock has got, in samples, since it was set. Silence the device
    // played while the decoder fell behind still counts as queued ahead of what follows
    // it, which would otherwise put the clock back.
    heard: f64,
}

struct Shared {
    state: Mutex<State>,
    audio: Mutex<AudioBuffer>,
    // Wakes the decoding thread: room in the buffers, or a seek.
    wake: Condvar,
    // Bumped on every load, seek and clear; output decoded for an older one is dropped.
    generation: AtomicU64,
    playing: AtomicBool,
    muted: AtomicBool,
    volume: AtomicU32,
}

impl Shared {
    fn is_current(&self, generation: u64) -> bool {
        self.generation.load(Ordering::SeqCst) == generation
    }

    // Media seconds played since the clock was set, before the rate is applied.
    fn elapsed(&self, state: &State) -> f64 {
        if state.audio_clock {
            let output = state.output;
            let per_second = output.sample_rate as f64 * output.channels as f64;
            let mut audio = lock(&self.audio);

            // The device drains what is queued in it at the sample rate.
            let drained = audio
                .queued_at
                .map(|at| at.elapsed().as_secs_f64() * per_second)
                .unwrap_or(0.0)
                .min(audio.queued as f64);
            let heard = (audio.played as f64 - audio.queued as f64 + drained).max(audio.heard);
            audio.heard = heard;

            heard.max(0.0) / per_second
        } else if state.show_next {
            // Held until the frame a seek landed on is up.
            state.wall_elapsed
        } else {
            state.wall_elapsed
                + state
                    .wall_since
                    .map(|since| since.elapsed().as_secs_f64())
                    .unwrap_or(0.0)
        }
    }

    fn time(&self, state: &State) -> f64 {
        let time = state.base + self.elapsed(state) * state.rate as f64;

        match state.info {
            Some(info) if info.duration > 0.0 => time.min(info.duration),
            _ => time,
        }
    }

    fn ended(&self, state: &State) -> bool {
        let Some(info) = state.info else { return false };

        if state.audio_clock {
            state.decoded_all && lock(&self.audio).samples.is_empty()
        } else {
            (state.decoded_all && state.pictures.is_empty())
                || (info.duration > 0.0 && self.time(state) >= info.duration)
        }
    }

    // Put up the frames whose time has come; the last of them stays on screen.
    fn present(&self, state: &mut State) {
        if state.show_next
            && let Some(picture) = state.pictures.pop_front()
        {
            state.frame = Some(picture.image);
            state.show_next = false;

            // The wall clock starts from the frame, not from when it was asked for.
            if state.wall_since.is_some() {
                state.wall_since = Some(Instant::now());
            }
        }

        let now = self.time(state);
        while state
            .pictures
            .front()
            .is_some_and(|picture| picture.time <= now)
        {
            state.frame = state.pictures.pop_front().map(|picture| picture.image);
        }
    }

    // Queue a decoded frame's image, unless a seek has moved on from what it was decoded for
    // (false then).
    fn queue(&self, generation: u64, time: f64, image: image::RgbaImage) -> bool {
        let image = Arc::new(RenderImage::new(smallvec::smallvec![image::Frame::new(
            image
        )]));

        let mut state = lock(&self.state);
        if !self.is_current(generation) {
            return false;
        }

        state.pictures.push_back(Picture { time, image });

        // Where a seek landed goes up at once, even while paused.
        if state.show_next {
            self.present(&mut state);
        }
        true
    }

    // Set the clock to `position` and drop everything decoded for the old one.
    fn reset(&self, state: &mut State, position: f64) {
        let generation = self.generation.fetch_add(1, Ordering::SeqCst) + 1;

        let mut audio = lock(&self.audio);
        audio.samples.clear();
        audio.generation = generation;
        audio.played = 0;
        audio.queued = 0;
        audio.queued_at = None;
        audio.heard = 0.0;
        drop(audio);

        state.base = position;
        state.pictures.clear();
        state.show_next = true;
        state.decoded_all = false;
        state.wall_elapsed = 0.0;
        state.wall_since = self.playing.load(Ordering::SeqCst).then(Instant::now);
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
        if written > 0 {
            let timestamp = info.timestamp();
            let latency = timestamp.playback.duration_since(timestamp.callback);
            audio.queued =
                ((latency.as_secs_f64() * per_second) as u64 + written as u64).min(audio.played);
            audio.queued_at = Some(Instant::now());
        }
        drop(audio);
        shared.wake.notify_one();
    }

    // Paused, or the decoder has fallen behind: silence, while what went out before goes on
    // draining. Forgetting it would put the clock ahead of the sound by the device's
    // latency, and back again once there was more to play. Paused, the clock stops where
    // the sound runs out.
    if written == 0 {
        let mut audio = lock(&shared.audio);
        if let Some(at) = audio.queued_at {
            let drained = (at.elapsed().as_secs_f64() * per_second) as u64;
            audio.queued = audio.queued.saturating_sub(drained);
            audio.queued_at = Some(Instant::now());
        }
    }

    for slot in &mut output[written..] {
        *slot = T::from_sample(0.0f32);
    }
}

// The hosts to try, best first. On Linux ALSA's own default is the first sound card, which
// is not necessarily where the desktop is sending audio; the sound server (PulseAudio, or
// PipeWire speaking its protocol) knows the output the user picked.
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

// An FFmpeg channel layout as filter options spell it: a channel mask, or a count when
// the channels have no standard order.
fn layout_option(layout: &av::ffi::AVChannelLayout) -> String {
    let channels = layout.nb_channels.max(1);

    unsafe {
        if layout.order == av::ffi::AVChannelOrder::AV_CHANNEL_ORDER_NATIVE && layout.u.mask != 0 {
            return format!("0x{:x}", layout.u.mask);
        }

        let mut standard = std::mem::zeroed::<av::ffi::AVChannelLayout>();
        av::ffi::av_channel_layout_default(&mut standard, channels);
        let option = if standard.order == av::ffi::AVChannelOrder::AV_CHANNEL_ORDER_NATIVE
            && standard.u.mask != 0
        {
            format!("0x{:x}", standard.u.mask)
        } else {
            format!("{channels}C")
        };
        av::ffi::av_channel_layout_uninit(&mut standard);
        option
    }
}

fn device_layout(channels: u16) -> String {
    let mut layout = unsafe { std::mem::zeroed::<av::ffi::AVChannelLayout>() };
    layout.nb_channels = channels as c_int;
    layout_option(&layout)
}

// Decoded audio to what the device takes: packed f32 at its rate and channel count, sped
// up or slowed down without changing pitch.
fn audio_graph(
    decoded: &frame::Audio,
    rate: f32,
    output: Output,
) -> Result<filter::Graph, av::Error> {
    let mut graph = filter::Graph::new();
    let layout = unsafe { &(*decoded.as_ptr()).ch_layout };

    let source = format!(
        "time_base=1/{rate}:sample_rate={rate}:sample_fmt={format}:channel_layout={layout}",
        rate = decoded.rate(),
        format = decoded.format().name(),
        layout = layout_option(layout),
    );
    graph.add(
        &filter::find("abuffer").ok_or(av::Error::FilterNotFound)?,
        "in",
        &source,
    )?;
    graph.add(
        &filter::find("abuffersink").ok_or(av::Error::FilterNotFound)?,
        "out",
        "",
    )?;

    let convert = format!(
        "aformat=sample_fmts=flt:sample_rates={}:channel_layouts={}",
        output.sample_rate,
        device_layout(output.channels)
    );
    let spec = if (rate - 1.0).abs() > f32::EPSILON {
        format!("atempo={rate},{convert}")
    } else {
        convert
    };

    graph.output("in", 0)?.input("out", 0)?.parse(&spec)?;
    graph.validate()?;
    Ok(graph)
}

struct AudioDecoding {
    stream: usize,
    time_base: f64,
    decoder: decoder::Audio,
    graph: Option<filter::Graph>,
    rate: f32,
}

impl AudioDecoding {
    fn open(input: &Input, index: usize, rate: f32) -> Option<Self> {
        let stream = input.context.stream(index)?;
        let context = codec::context::Context::from_parameters(stream.parameters()).ok()?;
        let mut decoder = context.decoder();
        decoder.set_packet_time_base(stream.time_base());

        Some(Self {
            stream: index,
            time_base: seconds(stream.time_base()),
            decoder: decoder.audio().ok()?,
            graph: None,
            rate,
        })
    }

    // Run a decoded frame (or, with `None`, the end of the stream) through the filters and
    // return the samples that come out.
    fn filter(&mut self, decoded: Option<&frame::Audio>, output: Output) -> Vec<f32> {
        let mut samples = Vec::new();

        if let Some(decoded) = decoded {
            if self.graph.is_none() {
                self.graph = audio_graph(decoded, self.rate, output).ok();
            }

            let added = self
                .graph
                .as_mut()
                .and_then(|graph| graph.get("in"))
                .is_some_and(|mut source| source.source().add(decoded).is_ok());

            // The stream changed format mid-way: a graph for the new one.
            if !added {
                self.graph = audio_graph(decoded, self.rate, output).ok();
                let added = self
                    .graph
                    .as_mut()
                    .and_then(|graph| graph.get("in"))
                    .is_some_and(|mut source| source.source().add(decoded).is_ok());
                if !added {
                    return samples;
                }
            }
        } else if let Some(mut source) = self.graph.as_mut().and_then(|graph| graph.get("in")) {
            let _ = source.source().flush();
        }

        let Some(mut sink) = self.graph.as_mut().and_then(|graph| graph.get("out")) else {
            return samples;
        };

        let mut filtered = frame::Audio::empty();
        while sink.sink().frame(&mut filtered).is_ok() {
            let count = filtered.samples() * filtered.channels() as usize;
            let Some(bytes) = filtered.data(0).get(..count * 4) else {
                continue;
            };

            samples.extend(
                bytes
                    .chunks_exact(4)
                    .map(|b| f32::from_ne_bytes([b[0], b[1], b[2], b[3]])),
            );
        }

        samples
    }
}

struct VideoDecoding {
    stream: usize,
    time_base: f64,
    decoder: decoder::Video,
    scaler: Scaler,
    size: (u32, u32),
    // How long a frame lasts, and when the next one is due, for frames without a timestamp.
    frame_duration: f64,
    next: f64,
    // The device decoding runs on, if any. Its pictures are made into images there by
    // `converter`, or where it can't, copied back through `download` for the scaler.
    device: Option<Arc<Device>>,
    converter: Option<Converter>,
    download: Download,
    // Packets in a row the device has failed on.
    errors: usize,
}

impl VideoDecoding {
    fn open(input: &Input, index: usize) -> Option<Self> {
        let stream = input.context.stream(index)?;
        let fps = seconds(stream.avg_frame_rate());
        let time_base = seconds(stream.time_base());

        let device = device();
        let decoder = video_decoder(
            input,
            index,
            codec::threading::Type::Frame,
            device.as_deref(),
        )
        .or_else(|| video_decoder(input, index, codec::threading::Type::Frame, None))?;
        let device = device.filter(|_| on_device(&decoder));
        let (width, height) = display_size(&decoder)?;
        let scale = (MAX_WIDTH / width).min(MAX_HEIGHT / height).min(1.0);

        Some(Self {
            stream: index,
            time_base,
            decoder,
            scaler: Scaler::default(),
            size: (even(width * scale), even(height * scale)),
            frame_duration: if fps > 0.0 {
                1.0 / fps.min(240.0)
            } else {
                0.04
            },
            next: 0.0,
            converter: device.as_deref().and_then(Converter::new),
            device,
            download: Download::default(),
            errors: 0,
        })
    }

    // A decoded picture, at `time`, as the image to show; on a device, made there if it can
    // be, or else copied back and converted here. The device's converter may give an earlier
    // picture's image instead, at that one's time. `Err` when the copy back fails.
    fn image(
        &mut self,
        decoded: &frame::Video,
        time: f64,
    ) -> Result<Option<(f64, image::RgbaImage)>, Fallback> {
        if self.device.is_none() {
            return Ok(self
                .scaler
                .run(decoded, self.size)
                .map(|image| (time, image)));
        }

        if let Some(converter) = &mut self.converter {
            match converter.run(decoded, time, self.size, &mut self.scaler) {
                Some(image) => return Ok(image),
                // What it can't make (a format the processor doesn't take), the scaler does
                // from here on.
                None => self.converter = None,
            }
        }

        let picture = self.download.run(decoded).ok_or(Fallback::Failed)?;
        Ok(self
            .scaler
            .run(picture, self.size)
            .map(|image| (time, image)))
    }
}

// Why a video goes back from its device to the CPU.
#[derive(Clone, Copy, PartialEq)]
enum Fallback {
    // The device turned the stream down (a profile it has no decoder for); FFmpeg went on
    // decoding it on the CPU, but on one thread.
    Declined,
    // The device has stopped decoding, or its pictures can't be copied back.
    Failed,
}

enum Step {
    More,
    End,
    Aborted,
}

// A source being played, owned by its decoding thread.
struct Media {
    input: Input,
    start: f64,
    info: Info,
    audio: Option<AudioDecoding>,
    video: Option<VideoDecoding>,
    output: Output,
    audio_capacity: usize,
    // Output before this (where a seek asked for) is decoded only to get there.
    target: f64,
    // How far into the source decoding has got, to tell a broken stream from a finished one.
    reached: f64,
}

impl Media {
    fn open(source: &str, abort: &Arc<AtomicBool>, output: Output, rate: f32) -> Option<Self> {
        let mut input = Input::open(source, abort)?;

        let audio = if output.has_device {
            input
                .audio_stream()
                .and_then(|index| AudioDecoding::open(&input, index, rate))
        } else {
            None
        };
        let video = input
            .video_stream()
            .and_then(|index| VideoDecoding::open(&input, index));

        // Audio with no device to play it on still runs, silently, on the wall clock.
        let silent = !output.has_device && input.audio_stream().is_some();
        if audio.is_none() && video.is_none() && !silent {
            return None;
        }

        let wanted: Vec<usize> = [
            audio.as_ref().map(|audio| audio.stream),
            video.as_ref().map(|video| video.stream),
        ]
        .into_iter()
        .flatten()
        .collect();
        input.keep_only(&wanted);

        Some(Self {
            start: input.start(),
            info: Info {
                duration: input.duration(),
            },
            input,
            audio,
            video,
            output,
            audio_capacity: output.sample_rate as usize
                * output.channels as usize
                * AUDIO_BUFFER_SECONDS,
            target: 0.0,
            reached: 0.0,
        })
    }

    // Whether there is enough decoded to wait for the clock to use some up.
    fn full(&self, shared: &Shared, state: &State) -> bool {
        if state.pictures.len() >= VIDEO_MAX {
            return true;
        }

        let audio_full =
            self.audio.is_none() || lock(&shared.audio).samples.len() >= self.audio_capacity;
        let video_full = self.video.is_none() || state.pictures.len() >= VIDEO_AHEAD;

        audio_full && video_full
    }

    fn seek(&mut self, position: f64, rate: f32) {
        self.input.seek(position, self.start);

        if let Some(audio) = &mut self.audio {
            audio.decoder.flush();
            audio.graph = None;
            audio.rate = rate;
        }
        if let Some(video) = &mut self.video {
            video.decoder.flush();
            video.next = position;
            if let Some(converter) = &mut video.converter {
                converter.clear();
            }
        }

        self.target = position;
        self.reached = position;
    }

    // Read and decode one packet.
    fn step(&mut self, shared: &Shared, generation: u64) -> Step {
        let mut packet = Packet::empty();

        match packet.read(&mut self.input.context) {
            Ok(()) => {
                let index = packet.stream();

                if self
                    .audio
                    .as_ref()
                    .is_some_and(|audio| audio.stream == index)
                {
                    self.decode_audio(Some(&packet), shared, generation);
                } else if self
                    .video
                    .as_ref()
                    .is_some_and(|video| video.stream == index)
                {
                    self.decode_video(Some(&packet), shared, generation);
                }

                Step::More
            }
            Err(av::Error::Exit) => Step::Aborted,
            Err(av::Error::Other { errno }) if errno == av::error::EAGAIN => {
                std::thread::sleep(Duration::from_millis(10));
                Step::More
            }
            // The end, or a read that failed for good: what the decoders hold back first.
            Err(_) => {
                self.decode_audio(None, shared, generation);
                self.decode_video(None, shared, generation);
                Step::End
            }
        }
    }

    fn decode_audio(&mut self, packet: Option<&Packet>, shared: &Shared, generation: u64) {
        let Some(audio) = &mut self.audio else { return };

        let _ = match packet {
            Some(packet) => audio.decoder.send_packet(packet),
            None => audio.decoder.send_eof(),
        };

        let mut samples = Vec::new();
        let mut decoded = frame::Audio::empty();

        while audio.decoder.receive_frame(&mut decoded).is_ok() {
            let rate = decoded.rate().max(1) as f64;

            if let Some(timestamp) = decoded.timestamp() {
                let time = timestamp as f64 * audio.time_base - self.start;
                let end = time + decoded.samples() as f64 / rate;
                self.reached = self.reached.max(end);

                if end <= self.target {
                    continue;
                }

                decoded.set_pts(Some((time * rate).round() as i64));
            }

            samples.extend(audio.filter(Some(&decoded), self.output));
        }

        if packet.is_none() {
            samples.extend(audio.filter(None, self.output));
        }

        if !samples.is_empty() {
            let mut buffer = lock(&shared.audio);
            if buffer.generation == generation {
                buffer.samples.extend(samples);
            }
        }
    }

    fn decode_video(&mut self, packet: Option<&Packet>, shared: &Shared, generation: u64) {
        let Some(video) = &mut self.video else { return };

        let sent = match packet {
            Some(packet) => video.decoder.send_packet(packet),
            None => video.decoder.send_eof(),
        };

        let mut fallback = None;
        if video.device.is_some() {
            match sent {
                Ok(()) | Err(av::Error::Eof) => {}
                Err(av::Error::Other { errno }) if errno == av::error::EAGAIN => {}
                Err(_) => {
                    video.errors += 1;
                    if video.errors >= DEVICE_ERRORS {
                        fallback = Some(Fallback::Failed);
                    }
                }
            }
        }

        let mut decoded = frame::Video::empty();

        while fallback.is_none() && video.decoder.receive_frame(&mut decoded).is_ok() {
            if video.device.is_some() {
                video.errors = 0;

                if !in_device_memory(&decoded) {
                    fallback = Some(Fallback::Declined);
                    break;
                }
            }

            let time = decoded
                .timestamp()
                .map(|timestamp| timestamp as f64 * video.time_base - self.start)
                .unwrap_or(video.next);
            video.next = time + video.frame_duration;
            self.reached = self.reached.max(time);

            // Short of where a seek asked for: decoded only to get there.
            if time + video.frame_duration <= self.target {
                continue;
            }

            // Already behind the clock (decoding can't keep up): not worth converting.
            {
                let state = lock(&shared.state);
                if !shared.is_current(generation) {
                    return;
                }
                if !state.show_next && time + LATE_FRAME < shared.time(&state) {
                    continue;
                }
            }

            let (time, image) = match video.image(&decoded, time) {
                Ok(Some(image)) => image,
                Ok(None) => continue,
                Err(failed) => {
                    fallback = Some(failed);
                    break;
                }
            };
            if !shared.queue(generation, time, image) {
                return;
            }
        }

        if let Some(fallback) = fallback {
            self.decode_on_cpu(fallback, shared, generation);
        } else if packet.is_none()
            && let Some((time, image)) = video.converter.as_mut().and_then(Converter::finish)
        {
            shared.queue(generation, time, image);
        }
    }

    // Take the video off its device: a decoder on the CPU, threaded, picks it up from the
    // playhead, as after a seek, since it has none of the old one's pictures to go on.
    fn decode_on_cpu(&mut self, fallback: Fallback, shared: &Shared, generation: u64) {
        let Some(video) = &mut self.video else { return };
        let Some(decoder) = video_decoder(
            &self.input,
            video.stream,
            codec::threading::Type::Frame,
            None,
        ) else {
            return;
        };

        if let Some(device) = video.device.take()
            && fallback == Fallback::Failed
        {
            forget_device(&device);
        }
        video.decoder = decoder;
        video.converter = None;
        video.download = Download::default();

        let mut state = lock(&shared.state);
        // A seek on its way starts it over anyway.
        if shared.is_current(generation) && state.seek.is_none() {
            let position = shared.time(&state);
            shared.reset(&mut state, position);
            state.seek = Some(position);
        }
    }
}

// The decoding thread of one source: open it, then decode ahead of the clock, taking
// seeks as they come, until told to stop.
fn run(shared: Arc<Shared>, source: String, abort: Arc<AtomicBool>) {
    let (output, rate) = {
        let state = lock(&shared.state);
        (state.output, state.rate)
    };

    let Some(mut media) = Media::open(&source, &abort, output, rate) else {
        if !abort.load(Ordering::SeqCst) {
            lock(&shared.state).failed = true;
        }
        return;
    };

    let mut generation = {
        let mut state = lock(&shared.state);
        if abort.load(Ordering::SeqCst) {
            return;
        }

        state.info = Some(media.info);
        state.audio_clock = media.audio.is_some();

        // Seeked while it was opening: start from there.
        if state.seek.is_none() && state.base > 0.0 {
            state.seek = Some(state.base);
        }

        shared.generation.load(Ordering::SeqCst)
    };

    let mut ended = false;

    loop {
        if abort.load(Ordering::SeqCst) {
            return;
        }

        let seek = {
            let mut state = lock(&shared.state);

            // Keeps frames moving even when nothing is drawing them.
            shared.present(&mut state);

            match state.seek.take() {
                Some(position) => {
                    generation = shared.generation.load(Ordering::SeqCst);
                    Some((position, state.rate))
                }
                None if ended || media.full(&shared, &state) => {
                    let _ = shared.wake.wait_timeout(state, Duration::from_millis(20));
                    continue;
                }
                None => None,
            }
        };

        if let Some((position, rate)) = seek {
            media.seek(position, rate);
            ended = false;
            continue;
        }

        match media.step(&shared, generation) {
            Step::More => {}
            Step::Aborted => return,
            Step::End => {
                ended = true;

                // Stopped well short of the end: the stream broke rather than finished.
                let broken =
                    media.info.duration > 0.0 && media.reached < media.info.duration - EARLY_END;

                let mut state = lock(&shared.state);
                if shared.is_current(generation) {
                    state.decoded_all = true;
                    state.failed |= broken;
                }
            }
        }
    }
}

pub struct Player {
    shared: Arc<Shared>,
    // Keeps the output device open; `None` when there is no usable device.
    _stream: Option<cpal::Stream>,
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
                audio_clock: false,
                wall_elapsed: 0.0,
                wall_since: None,
                pictures: VecDeque::new(),
                frame: None,
                show_next: false,
                decoded_all: false,
                seek: None,
                output: Output {
                    has_device: false,
                    sample_rate: 48_000,
                    channels: 2,
                },
                abort: Arc::default(),
            }),
            audio: Mutex::default(),
            wake: Condvar::new(),
            generation: AtomicU64::new(0),
            playing: AtomicBool::new(false),
            muted: AtomicBool::new(false),
            volume: AtomicU32::new(1.0f32.to_bits()),
        });

        // Ready, if there is one to use, by the time the first video plays.
        find_device();

        let stream = open_stream(&shared).map(|(stream, sample_rate, channels)| {
            lock(&shared.state).output = Output {
                has_device: true,
                sample_rate,
                channels,
            };
            stream
        });

        Self {
            shared,
            _stream: stream,
        }
    }

    // Start a decoding thread for the source in `state`, from `position`.
    fn start(&self, state: &mut State, position: f64) {
        state.abort.store(true, Ordering::SeqCst);
        state.abort = Arc::default();

        self.shared.reset(state, position);
        state.info = None;
        state.failed = false;
        state.seek = None;
        state.audio_clock = false;

        let shared = self.shared.clone();
        let source = state.source.clone();
        let abort = state.abort.clone();
        std::thread::spawn(move || run(shared, source, abort));
    }

    /// Load a remote URL or an absolute path on disk. The source is opened off the main
    /// thread; `status` turns `Ready` (or `Failed`) once that is done.
    pub fn set_source(&mut self, source: &str, _is_file: bool) -> bool {
        let mut state = lock(&self.shared.state);
        state.source = source.to_string();
        state.frame = None;
        self.start(&mut state, 0.0);
        true
    }

    pub fn clear(&mut self) {
        let mut state = lock(&self.shared.state);
        state.abort.store(true, Ordering::SeqCst);
        self.shared.reset(&mut state, 0.0);

        state.source.clear();
        state.info = None;
        state.failed = false;
        state.seek = None;
        state.frame = None;
        self.shared.wake.notify_all();
    }

    pub fn play(&mut self) {
        let mut state = lock(&self.shared.state);

        // Played to the end: start over from the top. Broke off: start again from there.
        if state.failed && !state.source.is_empty() {
            let position = self.shared.time(&state);
            self.start(&mut state, position);
        } else if self.shared.ended(&state) {
            self.shared.reset(&mut state, 0.0);
            state.seek = Some(0.0);
            self.shared.wake.notify_all();
        }

        if !self.shared.playing.swap(true, Ordering::SeqCst) {
            state.wall_since = Some(Instant::now());
        }
    }

    pub fn pause(&mut self) {
        let mut state = lock(&self.shared.state);

        if self.shared.playing.swap(false, Ordering::SeqCst)
            && let Some(since) = state.wall_since.take()
            && !state.show_next
        {
            state.wall_elapsed += since.elapsed().as_secs_f64();
        }
    }

    /// Dragging the seek bar asks many times a second; each replaces the last one the
    /// decoding thread has not got to, so it only ever works towards the newest.
    pub fn seek(&mut self, seconds_from_start: f64) {
        let mut state = lock(&self.shared.state);

        let position = match state.info {
            Some(info) if info.duration > 0.0 => seconds_from_start.clamp(0.0, info.duration),
            _ => seconds_from_start.max(0.0),
        };

        self.shared.reset(&mut state, position);
        // Still opening: it starts from `base` once it is done.
        if state.info.is_some() {
            state.seek = Some(position);
        }
        self.shared.wake.notify_all();
    }

    pub fn set_volume(&mut self, volume: f32) {
        self.shared
            .volume
            .store(volume.clamp(0.0, 1.0).to_bits(), Ordering::Relaxed);
    }

    pub fn set_muted(&mut self, muted: bool) {
        self.shared.muted.store(muted, Ordering::Relaxed);
    }

    /// The tempo is applied as the audio is decoded, so a change picks decoding up again
    /// at the playhead.
    pub fn set_rate(&mut self, rate: f32, _playing: bool) {
        let rate = rate.clamp(0.5, 4.0);
        let mut state = lock(&self.shared.state);

        if (state.rate - rate).abs() <= f32::EPSILON {
            return;
        }

        let position = self.shared.time(&state);
        state.rate = rate;

        if state.info.is_some() {
            self.shared.reset(&mut state, position);
            state.seek = Some(position);
            self.shared.wake.notify_all();
        }
    }

    pub fn current_time(&self) -> f64 {
        let state = lock(&self.shared.state);

        match state.info {
            Some(info) if info.duration > 0.0 && !state.failed && self.shared.ended(&state) => {
                info.duration
            }
            Some(_) => self.shared.time(&state),
            None => state.base,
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
            || self.shared.ended(&state)
        {
            TimeControl::Paused
        } else if !state.decoded_all
            && if state.audio_clock {
                lock(&self.shared.audio).samples.is_empty()
            } else {
                state.show_next
            }
        {
            TimeControl::Waiting
        } else {
            TimeControl::Playing
        }
    }

    /// The video frame due now. `None` for audio, or before the first frame arrives.
    pub fn video_frame(&mut self) -> Option<VideoFrame> {
        let mut state = lock(&self.shared.state);
        self.shared.present(&mut state);
        self.shared.wake.notify_one();

        state.frame.clone().map(VideoFrame::Image)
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

#[cfg(test)]
mod tests {
    use super::*;

    // Plays `LUMIERE_TEST_MEDIA` (a video with sound, 25 fps or more) on the real audio
    // device, and checks the clock keeps up with the wall clock and only goes forward, and
    // that the picture keeps up with the clock. It needs a sound device, so it only runs
    // when asked: `LUMIERE_TEST_MEDIA=<file> cargo test --release -- --ignored`.
    #[test]
    #[ignore]
    fn playback_keeps_time() {
        let Some(source) = std::env::var_os("LUMIERE_TEST_MEDIA") else {
            return;
        };
        let mut player = Player::new();
        player.set_source(&source.to_string_lossy(), true);

        let opened = Instant::now();
        while player.status() != ItemStatus::Ready {
            assert!(opened.elapsed() < Duration::from_secs(10), "never opened");
            std::thread::sleep(Duration::from_millis(10));
        }

        player.play();
        let started = Instant::now();
        let (mut last, mut frames, mut stalls) = (0.0, 0, 0);
        let mut shown: Option<Arc<RenderImage>> = None;

        while started.elapsed() < Duration::from_secs(6) {
            if let Some(VideoFrame::Image(image)) = player.video_frame()
                && shown
                    .as_ref()
                    .is_none_or(|shown| !Arc::ptr_eq(shown, &image))
            {
                frames += 1;
                shown = Some(image);
            }

            let time = player.current_time();
            assert!(time >= last, "the clock went back from {last} to {time}");
            last = time;

            // Past the start (a 4K decoder takes a moment to get going), decoding should
            // stay ahead of the clock.
            if started.elapsed() > Duration::from_secs(1)
                && player.time_control() == TimeControl::Waiting
            {
                stalls += 1;
            }

            std::thread::sleep(Duration::from_millis(10));
        }

        let wall = started.elapsed().as_secs_f64();
        assert!(
            (last - wall).abs() < 0.25,
            "the clock at {last} after {wall} s"
        );
        assert_eq!(stalls, 0, "stalled waiting for decoded audio");
        // 25 fps for six seconds, less a little for the start.
        assert!(frames >= 140, "only {frames} frames shown in {wall} s");
    }
}
