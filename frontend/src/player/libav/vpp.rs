//! Pictures decoded with VA-API or CUDA scaled to the size shown on the GPU by FFmpeg's
//! filter for the device (`scale_vaapi`, `scale_cuda`), so what is copied back is no larger
//! than what is shown. `scale_vaapi` converts them to BGRA there too where the driver can,
//! and what comes back is the finished image; `scale_cuda` only converts between RGB
//! formats, and the scaled-down picture goes to swscale as one copied back whole would.
//! VDPAU has no such filter, and keeps to the copy back.

use std::ffi::c_int;

use super::{Device, Download, Scaler, av, copy_image, filter, frame};

pub(super) struct Converter {
    filter: &'static str,
    // Whether the filter may convert to RGB.
    rgb: bool,
    // The graph, whether it converts to RGB, and what it was made for: the decoder's pool of
    // pictures, their size and the size to scale to.
    graph: Option<(Key, bool, filter::Graph)>,
    filtered: frame::Video,
    mapped: frame::Video,
    download: Download,
}

type Key = (usize, u32, u32, u32, u32);

impl Converter {
    pub(super) fn new(device: &Device) -> Option<Self> {
        let (filter, rgb) = match device.kind {
            av::ffi::AVHWDeviceType::AV_HWDEVICE_TYPE_VAAPI => ("scale_vaapi", true),
            av::ffi::AVHWDeviceType::AV_HWDEVICE_TYPE_CUDA => ("scale_cuda", false),
            _ => return None,
        };
        filter::find(filter)?;

        Some(Self {
            filter,
            rgb,
            graph: None,
            filtered: frame::Video::empty(),
            mapped: frame::Video::empty(),
            download: Download::default(),
        })
    }

    // The picture, in the decoder's pool on the device, as BGRA of `size`; through `scaler`
    // when the device only scales it.
    pub(super) fn run(
        &mut self,
        picture: &frame::Video,
        (width, height): (u32, u32),
        scaler: &mut Scaler,
    ) -> Option<image::RgbaImage> {
        // Each picture has its own reference to the pool.
        let frames = unsafe { (*picture.as_ptr()).hw_frames_ctx.as_ref()?.data };

        let key = (
            frames as usize,
            picture.width(),
            picture.height(),
            width,
            height,
        );
        if self.graph.as_ref().is_none_or(|(made, ..)| *made != key) {
            self.graph = None;

            // To BGRA if the filter and the driver can, or else only scaled.
            let converting = self
                .rgb
                .then(|| self.graph(picture, (width, height), true).ok())
                .flatten();
            let (rgb, graph) = match converting {
                Some(graph) => (true, graph),
                None => (false, self.graph(picture, (width, height), false).ok()?),
            };
            self.graph = Some((key, rgb, graph));
        }
        let (_, rgb, graph) = self.graph.as_mut()?;
        let rgb = *rgb;

        unsafe {
            // Kept: the picture is still the decoder's.
            let added = av::ffi::av_buffersrc_add_frame_flags(
                graph.get("in")?.as_mut_ptr(),
                picture.as_ptr() as *mut _,
                av::ffi::AV_BUFFERSRC_FLAG_KEEP_REF as c_int,
            );
            if added < 0 {
                return None;
            }
        }
        graph.get("out")?.sink().frame(&mut self.filtered).ok()?;

        if !rgb {
            let copied = self.download.run(&self.filtered)?;
            return scaler.run(copied, (width, height));
        }

        unsafe {
            let mapped = self.mapped.as_mut_ptr();
            av::ffi::av_frame_unref(mapped);

            // Mapped where the driver can, and read straight out of its memory; otherwise
            // copied back, into the same memory each time, first.
            let read = av::ffi::AV_HWFRAME_MAP_READ as c_int;
            let image = if av::ffi::av_hwframe_map(mapped, self.filtered.as_ptr(), read) >= 0 {
                copy_image(
                    (*mapped).data[0],
                    (*mapped).linesize[0] as usize,
                    (width, height),
                    false,
                )
            } else {
                let copied = self.download.run(&self.filtered)?.as_ptr();
                copy_image(
                    (*copied).data[0],
                    (*copied).linesize[0] as usize,
                    (width, height),
                    false,
                )
            };
            av::ffi::av_frame_unref(mapped);
            image
        }
    }

    fn graph(
        &self,
        picture: &frame::Video,
        (width, height): (u32, u32),
        rgb: bool,
    ) -> Result<filter::Graph, av::Error> {
        let mut graph = filter::Graph::new();

        // The source takes the decoder's pool of pictures, on its device, which it wants
        // before it is set up, so it is given everything that way rather than as options.
        unsafe {
            let buffer = filter::find("buffer").ok_or(av::Error::FilterNotFound)?;
            let source = av::ffi::avfilter_graph_alloc_filter(
                graph.as_mut_ptr(),
                buffer.as_ptr(),
                c"in".as_ptr(),
            );
            let parameters = av::ffi::av_buffersrc_parameters_alloc();
            if source.is_null() || parameters.is_null() {
                av::ffi::av_free(parameters as *mut _);
                return Err(av::Error::Bug);
            }

            let picture = picture.as_ptr();
            (*parameters).format = (*picture).format;
            (*parameters).width = (*picture).width;
            (*parameters).height = (*picture).height;
            (*parameters).time_base = av::ffi::AVRational { num: 1, den: 1 };
            (*parameters).sample_aspect_ratio = av::ffi::AVRational { num: 1, den: 1 };
            (*parameters).hw_frames_ctx = (*picture).hw_frames_ctx;
            let set = av::ffi::av_buffersrc_parameters_set(source, parameters);
            av::ffi::av_free(parameters as *mut _);

            match set {
                0.. => match av::ffi::avfilter_init_str(source, std::ptr::null()) {
                    0.. => {}
                    error => return Err(av::Error::from(error)),
                },
                error => return Err(av::Error::from(error)),
            }
        }
        graph.add(
            &filter::find("buffersink").ok_or(av::Error::FilterNotFound)?,
            "out",
            "",
        )?;

        // `bgr0` is BGRA with the alpha left undefined; it is set as the image is copied.
        let spec = match rgb {
            true => format!("{}=w={width}:h={height}:format=bgr0", self.filter),
            false => format!("{}=w={width}:h={height}", self.filter),
        };
        graph.output("in", 0)?.input("out", 0)?.parse(&spec)?;
        graph.validate()?;
        Ok(graph)
    }
}
