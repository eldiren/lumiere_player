//! Windows: pictures decoded with D3D11VA scaled to the size shown and converted to BGRA by
//! the GPU's video processor, so what is copied back is the finished image rather than a
//! full-size NV12 picture for swscale to convert.

use std::ffi::c_void;
use std::mem::ManuallyDrop;

use windows::Win32::Foundation::RECT;
use windows::Win32::Graphics::Direct3D11::*;
use windows::Win32::Graphics::Dxgi::Common::*;
use windows::core::Interface;

use super::{Device, av, copy_image, frame};

// FFmpeg's `AVD3D11VADeviceContext` (libavutil/hwcontext_d3d11va.h), which ffmpeg-sys-next
// leaves out.
#[repr(C)]
struct DeviceContext {
    device: *mut c_void,
    device_context: *mut c_void,
    video_device: *mut c_void,
    video_context: *mut c_void,
    lock: Option<unsafe extern "C" fn(*mut c_void)>,
    unlock: Option<unsafe extern "C" fn(*mut c_void)>,
    lock_ctx: *mut c_void,
    bind_flags: u32,
    misc_flags: u32,
}

// The device's immediate context, held: the decoders on it use it from their own threads.
struct Locked<'a>(&'a DeviceContext);

impl<'a> Locked<'a> {
    fn new(context: &'a DeviceContext) -> Self {
        if let Some(lock) = context.lock {
            unsafe { lock(context.lock_ctx) }
        }
        Self(context)
    }
}

impl Drop for Locked<'_> {
    fn drop(&mut self) {
        if let Some(unlock) = self.0.unlock {
            unsafe { unlock(self.0.lock_ctx) }
        }
    }
}

// A video processor for one input format and size and one output size, with the texture it
// draws into and two to copy that back through: one the GPU is filling while the other is
// read.
struct Processor {
    key: (DXGI_FORMAT, u32, u32, u32, u32),
    enumerator: ID3D11VideoProcessorEnumerator,
    processor: ID3D11VideoProcessor,
    output: ID3D11Texture2D,
    view: ID3D11VideoProcessorOutputView,
    staging: [ID3D11Texture2D; 2],
}

impl Processor {
    fn new(
        device: &ID3D11Device,
        video: &ID3D11VideoDevice,
        (format, width, height, out_width, out_height): (DXGI_FORMAT, u32, u32, u32, u32),
    ) -> Option<Self> {
        unsafe {
            let enumerator = video
                .CreateVideoProcessorEnumerator(&D3D11_VIDEO_PROCESSOR_CONTENT_DESC {
                    InputFrameFormat: D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE,
                    InputWidth: width,
                    InputHeight: height,
                    OutputWidth: out_width,
                    OutputHeight: out_height,
                    Usage: D3D11_VIDEO_USAGE_PLAYBACK_NORMAL,
                    ..Default::default()
                })
                .ok()?;

            let takes = enumerator.CheckVideoProcessorFormat(format).ok()?;
            let gives = enumerator
                .CheckVideoProcessorFormat(DXGI_FORMAT_B8G8R8A8_UNORM)
                .ok()?;
            if takes & D3D11_VIDEO_PROCESSOR_FORMAT_SUPPORT_INPUT.0 as u32 == 0
                || gives & D3D11_VIDEO_PROCESSOR_FORMAT_SUPPORT_OUTPUT.0 as u32 == 0
            {
                return None;
            }

            let processor = video.CreateVideoProcessor(&enumerator, 0).ok()?;

            let mut desc = D3D11_TEXTURE2D_DESC {
                Width: out_width,
                Height: out_height,
                MipLevels: 1,
                ArraySize: 1,
                Format: DXGI_FORMAT_B8G8R8A8_UNORM,
                SampleDesc: DXGI_SAMPLE_DESC {
                    Count: 1,
                    Quality: 0,
                },
                Usage: D3D11_USAGE_DEFAULT,
                BindFlags: D3D11_BIND_RENDER_TARGET.0 as u32,
                CPUAccessFlags: 0,
                MiscFlags: 0,
            };
            let texture = |desc: &D3D11_TEXTURE2D_DESC| {
                let mut texture = None;
                device
                    .CreateTexture2D(desc, None, Some(&mut texture))
                    .ok()?;
                texture
            };
            let output = texture(&desc)?;

            desc.Usage = D3D11_USAGE_STAGING;
            desc.BindFlags = 0;
            desc.CPUAccessFlags = D3D11_CPU_ACCESS_READ.0 as u32;
            let staging = [texture(&desc)?, texture(&desc)?];

            let mut view = None;
            video
                .CreateVideoProcessorOutputView(
                    &output,
                    &enumerator,
                    &D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC {
                        ViewDimension: D3D11_VPOV_DIMENSION_TEXTURE2D,
                        Anonymous: D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC_0 {
                            Texture2D: D3D11_TEX2D_VPOV { MipSlice: 0 },
                        },
                    },
                    Some(&mut view),
                )
                .ok()?;

            Some(Self {
                key: (format, width, height, out_width, out_height),
                enumerator,
                processor,
                output,
                view: view?,
                staging,
            })
        }
    }
}

pub(super) struct Converter {
    // Holds the device, and so its lock, for as long as this uses it.
    reference: *mut av::ffi::AVBufferRef,
    hwctx: *const DeviceContext,
    device: ID3D11Device,
    context: ID3D11DeviceContext,
    video: ID3D11VideoDevice,
    video_context: ID3D11VideoContext,
    processor: Option<Processor>,
    // The staging texture a picture is on its way to, not read yet, and the picture's time.
    pending: Option<(usize, f64)>,
}

// Used by its video's decoding thread only, and the device context under its lock.
unsafe impl Send for Converter {}

impl Converter {
    pub(super) fn new(device: &Device) -> Option<Self> {
        if device.kind != av::ffi::AVHWDeviceType::AV_HWDEVICE_TYPE_D3D11VA {
            return None;
        }

        unsafe {
            let hwctx = (*((*device.context).data as *const av::ffi::AVHWDeviceContext)).hwctx
                as *const DeviceContext;
            let borrowed = &*hwctx;

            let converter = Self {
                device: ID3D11Device::from_raw_borrowed(&borrowed.device)?.clone(),
                context: ID3D11DeviceContext::from_raw_borrowed(&borrowed.device_context)?.clone(),
                video: ID3D11VideoDevice::from_raw_borrowed(&borrowed.video_device)?.clone(),
                video_context: ID3D11VideoContext::from_raw_borrowed(&borrowed.video_context)?
                    .clone(),
                reference: av::ffi::av_buffer_ref(device.context),
                hwctx,
                processor: None,
                pending: None,
            };

            (!converter.reference.is_null()).then_some(converter)
        }
    }

    // Send the picture at `time`, a texture of the decoder's, on its way to BGRA of `size`,
    // and read back the one before, which the GPU has made in the meantime: reading the one
    // just sent would wait for its decoding too (6 ms at 1080p on an RTX 3090, 8 to 14 at
    // 4K). `Some(None)` while there is none to read yet.
    pub(super) fn run(
        &mut self,
        picture: &frame::Video,
        time: f64,
        (width, height): (u32, u32),
    ) -> Option<Option<(f64, image::RgbaImage)>> {
        unsafe {
            let source = picture.as_ptr();
            if (*source).format != av::ffi::AVPixelFormat::AV_PIX_FMT_D3D11 as i32 {
                return None;
            }

            // The decoder's pictures are slices of one texture array.
            let raw = (*source).data[0] as *mut c_void;
            let texture = ID3D11Texture2D::from_raw_borrowed(&raw)?;
            let slice = (*source).data[1] as usize as u32;
            let mut desc = D3D11_TEXTURE2D_DESC::default();
            texture.GetDesc(&mut desc);

            let key = (
                desc.Format,
                picture.width(),
                picture.height(),
                width,
                height,
            );
            if self
                .processor
                .as_ref()
                .is_none_or(|processor| processor.key != key)
            {
                // The picture on its way goes with the old processor: a stream that changes
                // shape loses one.
                self.pending = None;
                self.processor = None;
                self.processor = Some(Processor::new(&self.device, &self.video, key)?);
            }
            let processor = self.processor.as_ref()?;
            let slot = self.pending.map_or(0, |(slot, _)| 1 - slot);

            let mut input = None;
            self.video
                .CreateVideoProcessorInputView(
                    texture,
                    &processor.enumerator,
                    &D3D11_VIDEO_PROCESSOR_INPUT_VIEW_DESC {
                        FourCC: 0,
                        ViewDimension: D3D11_VPIV_DIMENSION_TEXTURE2D,
                        Anonymous: D3D11_VIDEO_PROCESSOR_INPUT_VIEW_DESC_0 {
                            Texture2D: D3D11_TEX2D_VPIV {
                                MipSlice: 0,
                                ArraySlice: slice,
                            },
                        },
                    },
                    Some(&mut input),
                )
                .ok()?;

            {
                let _locked = Locked::new(&*self.hwctx);
                let video = &self.video_context;
                let vp = &processor.processor;

                video.VideoProcessorSetStreamFrameFormat(
                    vp,
                    0,
                    D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE,
                );
                // Only what is asked: no denoising or "enhancement" of the driver's choosing.
                video.VideoProcessorSetStreamAutoProcessingMode(vp, 0, false);
                // The texture is the coded size, larger than the picture by the codec's
                // padding.
                let visible = RECT {
                    left: 0,
                    top: 0,
                    right: picture.width() as i32,
                    bottom: picture.height() as i32,
                };
                video.VideoProcessorSetStreamSourceRect(vp, 0, true, Some(&visible));
                set_colors(video, vp, picture);

                let mut stream = D3D11_VIDEO_PROCESSOR_STREAM {
                    Enable: true.into(),
                    pInputSurface: ManuallyDrop::new(input),
                    ..Default::default()
                };
                let drawn =
                    video.VideoProcessorBlt(vp, &processor.view, 0, std::slice::from_ref(&stream));
                ManuallyDrop::drop(&mut stream.pInputSurface);
                drawn.ok()?;

                self.context
                    .CopyResource(&processor.staging[slot], &processor.output);
            }

            match self.pending.replace((slot, time)) {
                Some((slot, time)) => Some(Some((time, self.read(slot)?))),
                None => Some(None),
            }
        }
    }

    // The picture still on its way, at the end of the stream.
    pub(super) fn finish(&mut self) -> Option<(f64, image::RgbaImage)> {
        let (slot, time) = self.pending.take()?;
        Some((time, self.read(slot)?))
    }

    // Let go of the picture on its way, which a seek has left behind.
    pub(super) fn clear(&mut self) {
        self.pending = None;
    }

    fn read(&self, slot: usize) -> Option<image::RgbaImage> {
        let processor = self.processor.as_ref()?;
        let (_, _, _, width, height) = processor.key;
        let staging = &processor.staging[slot];
        let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();

        unsafe {
            {
                let _locked = Locked::new(&*self.hwctx);
                self.context
                    .Map(staging, 0, D3D11_MAP_READ, 0, Some(&mut mapped))
                    .ok()?;
            }

            // Read while the device is free for the decoders. The processor fills in the
            // alpha.
            let image = copy_image(
                mapped.pData as *const u8,
                mapped.RowPitch as usize,
                (width, height),
                true,
            );

            let _locked = Locked::new(&*self.hwctx);
            self.context.Unmap(staging, 0);
            image
        }
    }
}

impl Drop for Converter {
    fn drop(&mut self) {
        self.processor = None;
        unsafe { av::ffi::av_buffer_unref(&mut self.reference) }
    }
}

// The picture's YUV matrix, range and transfer, so the processor converts and, for HDR,
// tone maps it to standard RGB. Untagged pictures get what players assume from the size, as
// on the CPU.
unsafe fn set_colors(
    video: &ID3D11VideoContext,
    vp: &ID3D11VideoProcessor,
    picture: &frame::Video,
) {
    use av::color::{Range, Space, TransferCharacteristic};

    let full = picture.color_range() == Range::JPEG;
    let matrix = match picture.color_space() {
        Space::BT709 => 709,
        Space::BT2020NCL | Space::BT2020CL => 2020,
        Space::BT470BG | Space::SMPTE170M => 601,
        _ if picture.height() >= 720 => 709,
        _ => 601,
    };

    unsafe {
        // The newer interface knows BT.2020 and HDR transfers; the first only BT.601 and 709.
        if let Ok(video) = video.cast::<ID3D11VideoContext1>() {
            let transfer = picture.color_transfer_characteristic();
            let space = match (matrix, full) {
                (2020, _) if transfer == TransferCharacteristic::SMPTE2084 => {
                    DXGI_COLOR_SPACE_YCBCR_STUDIO_G2084_LEFT_P2020
                }
                (2020, false) if transfer == TransferCharacteristic::ARIB_STD_B67 => {
                    DXGI_COLOR_SPACE_YCBCR_STUDIO_GHLG_TOPLEFT_P2020
                }
                (2020, true) if transfer == TransferCharacteristic::ARIB_STD_B67 => {
                    DXGI_COLOR_SPACE_YCBCR_FULL_GHLG_TOPLEFT_P2020
                }
                (2020, false) => DXGI_COLOR_SPACE_YCBCR_STUDIO_G22_LEFT_P2020,
                (2020, true) => DXGI_COLOR_SPACE_YCBCR_FULL_G22_LEFT_P2020,
                (709, false) => DXGI_COLOR_SPACE_YCBCR_STUDIO_G22_LEFT_P709,
                (709, true) => DXGI_COLOR_SPACE_YCBCR_FULL_G22_LEFT_P709,
                (_, false) => DXGI_COLOR_SPACE_YCBCR_STUDIO_G22_LEFT_P601,
                (_, true) => DXGI_COLOR_SPACE_YCBCR_FULL_G22_LEFT_P601,
            };
            video.VideoProcessorSetStreamColorSpace1(vp, 0, space);
            video.VideoProcessorSetOutputColorSpace1(vp, DXGI_COLOR_SPACE_RGB_FULL_G22_NONE_P709);
        } else {
            // Bits: usage, RGB range (0 full), YCbCr matrix (1 BT.709), xvYCC, nominal range
            // (two bits: 1 studio, 2 full).
            let input = ((matrix != 601) as u32) << 2 | if full { 2 } else { 1 } << 4;
            video.VideoProcessorSetStreamColorSpace(
                vp,
                0,
                &D3D11_VIDEO_PROCESSOR_COLOR_SPACE { _bitfield: input },
            );
            video.VideoProcessorSetOutputColorSpace(
                vp,
                &D3D11_VIDEO_PROCESSOR_COLOR_SPACE { _bitfield: 0 },
            );
        }
    }
}
