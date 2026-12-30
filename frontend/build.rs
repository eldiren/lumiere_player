// Windows: embed the app icon (an .ico generated from assets/appIcon.png, as the macOS bundle
// generates its .icns) and version info in the executable. Decided by the target rather than
// the host: script/bundle-windows.sh builds for Windows on Linux.
fn main() {
    use image::ExtendedColorType;
    use image::codecs::ico::{IcoEncoder, IcoFrame};
    use image::imageops::FilterType;
    use std::{env, fs::File, path::PathBuf};

    println!("cargo:rerun-if-changed=build.rs");
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    println!("cargo:rerun-if-changed=assets/appIcon.png");

    let icon = image::open("assets/appIcon.png").expect("assets/appIcon.png");
    // The sizes Explorer, the taskbar and Alt+Tab ask for at the common display scales.
    let frames: Vec<IcoFrame> = [16, 20, 24, 32, 40, 48, 64, 128, 256]
        .into_iter()
        .map(|size| {
            let rgba = icon
                .resize_exact(size, size, FilterType::Lanczos3)
                .into_rgba8();
            IcoFrame::as_png(rgba.as_raw(), size, size, ExtendedColorType::Rgba8).unwrap()
        })
        .collect();
    let ico = PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("appIcon.ico");
    IcoEncoder::new(File::create(&ico).unwrap())
        .encode_images(&frames)
        .unwrap();

    winresource::WindowsResource::new()
        .set_icon(ico.to_str().unwrap())
        .set("ProductName", "Lumiere Player")
        .set("FileDescription", "Lumiere Player")
        .set("LegalCopyright", "Copyright © 2026 Logiciel Lumiere")
        .compile()
        .expect("embedding the Windows resources");
}
