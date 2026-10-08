//! System media integration: the hardware media keys (and headphone / AirPods buttons) and
//! the Now Playing entry in Control Center and on the lock screen.
//!
//! In the Electron build Chromium did this from `navigator.mediaSession.metadata`. Natively
//! it is two MediaPlayer-framework singletons: `MPRemoteCommandCenter` delivers the key
//! presses, `MPNowPlayingInfoCenter` shows what is playing. Linux (MPRIS over D-Bus) and
//! Windows (System Media Transport Controls) get the same through `souvlaki`.

use std::path::PathBuf;

/// What the system should show. Elapsed time is only a reference point — the system
/// advances it on its own from `rate` while `playing`.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct NowPlayingInfo {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration: f64,
    pub elapsed: f64,
    pub rate: f32,
    pub playing: bool,
    /// Cover art already on disk, if any.
    pub artwork: Option<PathBuf>,
}

#[cfg(target_os = "macos")]
pub use macos::NowPlaying;

#[cfg(not(target_os = "macos"))]
pub use controls::NowPlaying;

#[cfg(target_os = "macos")]
mod macos {
    use std::ptr::NonNull;

    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::{AnyThread, Message};
    use objc2_app_kit::NSImage;
    use objc2_foundation::{NSDictionary, NSNumber, NSString};
    use objc2_media_player::{
        MPChangePlaybackPositionCommandEvent, MPMediaItemArtwork, MPMediaItemPropertyAlbumTitle,
        MPMediaItemPropertyArtist, MPMediaItemPropertyArtwork, MPMediaItemPropertyPlaybackDuration,
        MPMediaItemPropertyTitle, MPNowPlayingInfoCenter,
        MPNowPlayingInfoPropertyElapsedPlaybackTime, MPNowPlayingInfoPropertyPlaybackRate,
        MPNowPlayingPlaybackState, MPRemoteCommand, MPRemoteCommandCenter, MPRemoteCommandEvent,
        MPRemoteCommandHandlerStatus,
    };

    use super::NowPlayingInfo;
    use crate::model::RemoteCommand;

    pub struct NowPlaying {
        // The command centre only keeps handlers alive as long as their target objects are.
        _targets: Vec<Retained<AnyObject>>,
    }

    fn object<T: Message>(value: Retained<T>) -> Retained<AnyObject> {
        // Every Objective-C object is an `AnyObject`.
        unsafe { Retained::cast_unchecked(value) }
    }

    impl NowPlaying {
        /// Register for the media keys. Must be called on the main thread.
        pub fn start(commands: async_channel::Sender<RemoteCommand>) -> Self {
            let center = unsafe { MPRemoteCommandCenter::sharedCommandCenter() };
            let mut targets = Vec::new();

            let mut bind =
                |command: Retained<MPRemoteCommand>,
                 make: fn(NonNull<MPRemoteCommandEvent>) -> RemoteCommand| {
                    let commands = commands.clone();

                    let handler = RcBlock::new(move |event: NonNull<MPRemoteCommandEvent>| {
                        match commands.try_send(make(event)) {
                            Ok(()) => MPRemoteCommandHandlerStatus::Success,
                            Err(_) => MPRemoteCommandHandlerStatus::CommandFailed,
                        }
                    });

                    unsafe {
                        command.setEnabled(true);
                        targets.push(command.addTargetWithHandler(&handler));
                    }
                };

            unsafe {
                bind(center.playCommand(), |_| RemoteCommand::Play);
                bind(center.pauseCommand(), |_| RemoteCommand::Pause);
                bind(center.togglePlayPauseCommand(), |_| {
                    RemoteCommand::PlayPause
                });
                bind(center.nextTrackCommand(), |_| RemoteCommand::Next);
                bind(center.previousTrackCommand(), |_| RemoteCommand::Prev);

                // Dragging the scrubber in Control Center.
                let position = center.changePlaybackPositionCommand();
                bind(Retained::into_super(position), |event| {
                    let event = event.cast::<MPChangePlaybackPositionCommandEvent>();
                    RemoteCommand::Seek {
                        time: event.as_ref().positionTime(),
                    }
                });
            }

            Self { _targets: targets }
        }

        pub fn update(&self, info: &NowPlayingInfo) {
            let center = unsafe { MPNowPlayingInfoCenter::defaultCenter() };

            let mut keys: Vec<&NSString> = Vec::new();
            let mut values: Vec<Retained<AnyObject>> = Vec::new();

            unsafe {
                keys.push(MPMediaItemPropertyTitle);
                values.push(object(NSString::from_str(&info.title)));

                if !info.artist.is_empty() {
                    keys.push(MPMediaItemPropertyArtist);
                    values.push(object(NSString::from_str(&info.artist)));
                }

                if !info.album.is_empty() {
                    keys.push(MPMediaItemPropertyAlbumTitle);
                    values.push(object(NSString::from_str(&info.album)));
                }

                keys.push(MPMediaItemPropertyPlaybackDuration);
                values.push(object(NSNumber::new_f64(info.duration)));

                keys.push(MPNowPlayingInfoPropertyElapsedPlaybackTime);
                values.push(object(NSNumber::new_f64(info.elapsed)));

                keys.push(MPNowPlayingInfoPropertyPlaybackRate);
                values.push(object(NSNumber::new_f64(if info.playing {
                    info.rate as f64
                } else {
                    0.
                })));

                let image = info.artwork.as_ref().and_then(|path| {
                    NSImage::initWithContentsOfFile(
                        NSImage::alloc(),
                        &NSString::from_str(&path.to_string_lossy()),
                    )
                });

                if let Some(image) = image {
                    let size = image.size();

                    // The system asks for the image at whatever size it wants to draw;
                    // the one decoded image serves every request.
                    let provider = RcBlock::new(move |_| {
                        NonNull::new(Retained::autorelease_ptr(image.clone()))
                            .expect("a retained image is never null")
                    });

                    keys.push(MPMediaItemPropertyArtwork);
                    values.push(object(
                        MPMediaItemArtwork::initWithBoundsSize_requestHandler(
                            MPMediaItemArtwork::alloc(),
                            size,
                            &provider,
                        ),
                    ));
                }

                let dictionary: Retained<NSDictionary<NSString, AnyObject>> =
                    NSDictionary::from_retained_objects(&keys, &values);

                center.setNowPlayingInfo(Some(&dictionary));

                // macOS does not infer this from the audio session the way iOS does; without
                // it the app never becomes the Now Playing app and gets no key presses.
                center.setPlaybackState(if info.playing {
                    MPNowPlayingPlaybackState::Playing
                } else {
                    MPNowPlayingPlaybackState::Paused
                });
            }
        }

        pub fn clear(&self) {
            unsafe {
                let center = MPNowPlayingInfoCenter::defaultCenter();
                center.setNowPlayingInfo(None);
                center.setPlaybackState(MPNowPlayingPlaybackState::Stopped);
            }
        }
    }
}

#[cfg(not(target_os = "macos"))]
mod controls {
    use std::cell::RefCell;
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};

    use souvlaki::{
        MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition,
        PlatformConfig, SeekDirection,
    };

    use super::NowPlayingInfo;
    use crate::model::RemoteCommand;

    // What a bare "seek forward / backward" from the system moves by.
    const SEEK_STEP: Duration = Duration::from_secs(10);

    // Where playback was at the last update, to turn relative seeks into absolute ones.
    #[derive(Clone, Copy)]
    struct Playhead {
        elapsed: f64,
        rate: f64,
        at: Instant,
    }

    impl Playhead {
        fn now(&self) -> f64 {
            self.elapsed + self.at.elapsed().as_secs_f64() * self.rate
        }
    }

    pub struct NowPlaying {
        commands: async_channel::Sender<RemoteCommand>,
        // Created on first use: Windows ties the controls to a window, which does not
        // exist yet when the store starts.
        controls: RefCell<Option<MediaControls>>,
        playhead: Arc<Mutex<Playhead>>,
    }

    // The app's main window, which the System Media Transport Controls attach to.
    #[cfg(windows)]
    fn window_handle() -> Option<*mut std::ffi::c_void> {
        use std::ffi::c_void;

        #[link(name = "user32")]
        unsafe extern "system" {
            fn EnumWindows(
                callback: unsafe extern "system" fn(*mut c_void, isize) -> i32,
                data: isize,
            ) -> i32;
            fn GetWindowThreadProcessId(window: *mut c_void, process: *mut u32) -> u32;
            fn IsWindowVisible(window: *mut c_void) -> i32;
        }

        unsafe extern "system" fn visit(window: *mut c_void, data: isize) -> i32 {
            let mut process = 0u32;

            unsafe {
                GetWindowThreadProcessId(window, &mut process);

                if process == std::process::id() && IsWindowVisible(window) != 0 {
                    *(data as *mut *mut c_void) = window;
                    return 0;
                }
            }

            1
        }

        let mut found: *mut c_void = std::ptr::null_mut();
        unsafe { EnumWindows(visit, &mut found as *mut _ as isize) };

        (!found.is_null()).then_some(found)
    }

    impl NowPlaying {
        pub fn start(commands: async_channel::Sender<RemoteCommand>) -> Self {
            let this = Self {
                commands,
                controls: RefCell::new(None),
                playhead: Arc::new(Mutex::new(Playhead {
                    elapsed: 0.0,
                    rate: 0.0,
                    at: Instant::now(),
                })),
            };

            this.connect();
            this
        }

        // Register with the system if that has not happened yet. Failure (no session bus,
        // no window yet) just leaves the media keys unbound until the next attempt.
        fn connect(&self) {
            if self.controls.borrow().is_some() {
                return;
            }

            #[cfg(windows)]
            let hwnd = match window_handle() {
                Some(hwnd) => Some(hwnd),
                None => return,
            };
            #[cfg(not(windows))]
            let hwnd = None;

            // One bus name per process, the way MPRIS asks of players that can run more than
            // once; a second copy claiming a taken name would fail.
            let dbus_name = format!("com.lolumi.lumiereplayer.instance{}", std::process::id());

            let Ok(mut controls) = MediaControls::new(PlatformConfig {
                display_name: "Lumiere Player",
                dbus_name: &dbus_name,
                hwnd,
            }) else {
                return;
            };

            let commands = self.commands.clone();
            let playhead = self.playhead.clone();

            let attached = controls.attach(move |event| {
                let position = || {
                    playhead
                        .lock()
                        .map(|playhead| playhead.now())
                        .unwrap_or(0.0)
                };
                let step = |direction, amount: Duration| RemoteCommand::Seek {
                    time: match direction {
                        SeekDirection::Forward => position() + amount.as_secs_f64(),
                        SeekDirection::Backward => (position() - amount.as_secs_f64()).max(0.0),
                    },
                };

                let command = match event {
                    MediaControlEvent::Play => RemoteCommand::Play,
                    MediaControlEvent::Pause | MediaControlEvent::Stop => RemoteCommand::Pause,
                    MediaControlEvent::Toggle => RemoteCommand::PlayPause,
                    MediaControlEvent::Next => RemoteCommand::Next,
                    MediaControlEvent::Previous => RemoteCommand::Prev,
                    MediaControlEvent::Seek(direction) => step(direction, SEEK_STEP),
                    MediaControlEvent::SeekBy(direction, amount) => step(direction, amount),
                    MediaControlEvent::SetPosition(MediaPosition(position)) => {
                        RemoteCommand::Seek {
                            time: position.as_secs_f64(),
                        }
                    }
                    _ => return,
                };

                let _ = commands.try_send(command);
            });

            if attached.is_ok() {
                *self.controls.borrow_mut() = Some(controls);
            }
        }

        pub fn update(&self, info: &NowPlayingInfo) {
            self.connect();

            if let Ok(mut playhead) = self.playhead.lock() {
                *playhead = Playhead {
                    elapsed: info.elapsed,
                    rate: if info.playing { info.rate as f64 } else { 0.0 },
                    at: Instant::now(),
                };
            }

            let mut controls = self.controls.borrow_mut();
            let Some(controls) = controls.as_mut() else {
                return;
            };

            let cover = info
                .artwork
                .as_ref()
                .map(|path| format!("file://{}", path.to_string_lossy()));

            let _ = controls.set_metadata(MediaMetadata {
                title: Some(&info.title),
                artist: (!info.artist.is_empty()).then_some(info.artist.as_str()),
                album: (!info.album.is_empty()).then_some(info.album.as_str()),
                cover_url: cover.as_deref(),
                duration: (info.duration > 0.0).then(|| Duration::from_secs_f64(info.duration)),
            });

            let progress = Some(MediaPosition(Duration::from_secs_f64(
                info.elapsed.max(0.0),
            )));

            let _ = controls.set_playback(if info.playing {
                MediaPlayback::Playing { progress }
            } else {
                MediaPlayback::Paused { progress }
            });
        }

        pub fn clear(&self) {
            if let Some(controls) = self.controls.borrow_mut().as_mut() {
                let _ = controls.set_playback(MediaPlayback::Stopped);
            }
        }
    }
}
