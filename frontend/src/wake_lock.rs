//! Keeping the display awake while a video plays. The Electron build asked Chromium for
//! this (`powerSaveBlocker`). AVFoundation does it by itself, but not the ffmpeg backend
//! macOS falls back to, so the desktop is told everywhere: an IOKit power assertion on
//! macOS, the screensaver / power-management inhibit calls over D-Bus on Linux,
//! `SetThreadExecutionState` on Windows.

pub struct WakeLock {
    held: bool,
    #[cfg(target_os = "linux")]
    requests: std::sync::mpsc::Sender<bool>,
    #[cfg(target_os = "macos")]
    assertion: Option<u32>,
}

#[cfg(target_os = "macos")]
mod iokit {
    use core_foundation::base::TCFType;
    use core_foundation::string::{CFString, CFStringRef};

    #[link(name = "IOKit", kind = "framework")]
    unsafe extern "C" {
        fn IOPMAssertionCreateWithName(
            kind: CFStringRef,
            level: u32,
            name: CFStringRef,
            id: *mut u32,
        ) -> i32;
        fn IOPMAssertionRelease(id: u32) -> i32;
    }

    const LEVEL_ON: u32 = 255;

    pub fn hold_display() -> Option<u32> {
        let kind = CFString::from_static_string("PreventUserIdleDisplaySleep");
        let name = CFString::from_static_string("Lumiere Player is playing video");
        let mut id = 0;

        let result = unsafe {
            IOPMAssertionCreateWithName(
                kind.as_concrete_TypeRef(),
                LEVEL_ON,
                name.as_concrete_TypeRef(),
                &mut id,
            )
        };

        (result == 0).then_some(id)
    }

    pub fn release(id: u32) {
        unsafe { IOPMAssertionRelease(id) };
    }
}

// The services that can hold off blanking, as (name, path, interface). Desktops differ in
// which they run — GNOME and KDE answer to the first, Xfce to the other two — so each one
// present is asked.
#[cfg(target_os = "linux")]
const INHIBITORS: [(&str, &str, &str); 3] = [
    (
        "org.freedesktop.ScreenSaver",
        "/org/freedesktop/ScreenSaver",
        "org.freedesktop.ScreenSaver",
    ),
    (
        "org.freedesktop.PowerManagement",
        "/org/freedesktop/PowerManagement/Inhibit",
        "org.freedesktop.PowerManagement.Inhibit",
    ),
    (
        "org.xfce.ScreenSaver",
        "/org/xfce/ScreenSaver",
        "org.xfce.ScreenSaver",
    ),
];

// Talks to the session bus off the main thread. The inhibits last only as long as the
// connection, so they cannot outlive the app even if it is killed.
#[cfg(target_os = "linux")]
fn serve(requests: std::sync::mpsc::Receiver<bool>) {
    let mut connection = None;
    let mut cookies: Vec<(usize, u32)> = Vec::new();

    for hold in requests {
        if connection.is_none() {
            connection = zbus::blocking::Connection::session().ok();
        }
        let Some(bus) = &connection else { continue };

        if hold {
            for (index, (name, path, interface)) in INHIBITORS.iter().enumerate() {
                let cookie = bus
                    .call_method(
                        Some(*name),
                        *path,
                        Some(*interface),
                        "Inhibit",
                        &("Lumiere Player", "Playing video"),
                    )
                    .ok()
                    .and_then(|reply| reply.body().deserialize::<u32>().ok());

                if let Some(cookie) = cookie {
                    cookies.push((index, cookie));
                }
            }
        } else {
            for (index, cookie) in cookies.drain(..) {
                let (name, path, interface) = INHIBITORS[index];
                let _ = bus.call_method(Some(name), path, Some(interface), "UnInhibit", &(cookie,));
            }
        }
    }
}

#[cfg(windows)]
fn set_execution_state(hold: bool) {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn SetThreadExecutionState(flags: u32) -> u32;
    }

    const ES_CONTINUOUS: u32 = 0x8000_0000;
    const ES_SYSTEM_REQUIRED: u32 = 0x0000_0001;
    const ES_DISPLAY_REQUIRED: u32 = 0x0000_0002;

    let flags = if hold {
        ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED
    } else {
        ES_CONTINUOUS
    };

    unsafe { SetThreadExecutionState(flags) };
}

impl WakeLock {
    pub fn new() -> Self {
        #[cfg(target_os = "linux")]
        let requests = {
            let (requests, incoming) = std::sync::mpsc::channel();
            std::thread::spawn(move || serve(incoming));
            requests
        };

        Self {
            held: false,
            #[cfg(target_os = "linux")]
            requests,
            #[cfg(target_os = "macos")]
            assertion: None,
        }
    }

    /// Hold or release the display. Cheap to call on every tick; only a change does anything.
    pub fn set(&mut self, hold: bool) {
        if self.held == hold {
            return;
        }
        self.held = hold;

        #[cfg(target_os = "linux")]
        let _ = self.requests.send(hold);

        #[cfg(windows)]
        set_execution_state(hold);

        #[cfg(target_os = "macos")]
        if hold {
            self.assertion = iokit::hold_display();
        } else if let Some(id) = self.assertion.take() {
            iokit::release(id);
        }
    }
}
