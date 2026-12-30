# Lumiere Player

Lumiere Player is a web, desktop and mobile modern audio/video player. It supports users, notes, bookmarks, local, and remote play.

Current version: **0.7.7**

## Supported Platforms

Lumiere Player supports Windows, macOS, Linux, iOS, and Android.

- `api/` is the backend and the web client: SvelteKit, GraphQL Yoga and MongoDB. The web player is served from the same server as the API (`/`, `/login`, `/signup`).
- `frontend/` is the desktop app: native Rust with [GPUI](https://www.gpui.rs/) and [GPUI Kit](https://gpui-kit.com/).
- `expo/` is the mobile app: React Native and Expo.

## Dependencies

The dependencies are documented in `api/package.json`, `expo/package.json` and `frontend/Cargo.toml`

## Building and running

You need your MongoDB server url, and SMTP information. The youtube proxy can be any valid proxy on the web or something you setup since in a VPS(Goole, Microsoft, AWS) they IP might be blocked or difficult. The cookies will allow you to get age restricted videos and videos that are private; they can be obtained via EditThisCookie in a Chromium based browser. The required environment variables can be seen in the docker-compose.yml. You can use this command line to get a base64 encryption key for the auth

```bash
openssl rand -base64 32
```

For the dev Docker

```bash
sudo COMPOSE_DOCKER_CLI_BUILD=1 DOCKER_BUILDKIT=1 docker-compose up -d --build lumiere_player_dev
```

You can then console into the docker to do builds

```bash
docker exec -it lumiere_player_dev /bin/bash
```

To build the production API Docker

```bash
sudo COMPOSE_DOCKER_CLI_BUILD=1 DOCKER_BUILDKIT=1 docker-compose up --build -d lumiere_player_api
```

### Web client

The web player lives in `api/` (`src/routes/(app)` plus `src/lib/{components,stores,client}`) and is served by the API server, so it needs no configuration: it talks to `/api/v1/graphql` on its own origin. Run it with the API:

```bash
cd api && pnpm start   # http://localhost:3001
```

The web client is a client-only SvelteKit route group (`ssr = false`). It keeps an offline mirror of the library in IndexedDB, and stores its preferences (volume, repeat/shuffle, ListenBrainz token, cached user) in localStorage and its view state in sessionStorage. It doesn't include the desktop-only features: no importing local files, no offline downloads, no YouTube capture and no remote play target.

### Desktop app (GPUI)

`frontend/` is the native desktop client. Requirements: Rust (stable, 1.88 or newer)

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

Per platform:

- **macOS**: macOS 12+ and Xcode (for the Metal toolchain). Playback uses AVFoundation.
- **Linux**: the development libraries GPUI and the audio output link against. On Debian/Ubuntu

  ```bash
  sudo apt install build-essential clang cmake pkg-config libfontconfig-dev libfreetype-dev libxcb1-dev libx11-xcb-dev libxkbcommon-dev libxkbcommon-x11-dev libwayland-dev libasound2-dev libssl-dev libzstd-dev libvulkan-dev libavformat-dev libavcodec-dev libavutil-dev libswscale-dev libswresample-dev libavfilter-dev libavdevice-dev
  ```

- **Windows**: Rust's MSVC toolchain (install it with `rustup-init.exe` from rustup.rs, or
  `winget install Rustlang.Rustup`), the MSVC build tools (the Visual Studio Build Tools with
  the "Desktop development with C++" workload are enough; the IDE isn't needed), LLVM (for
  `libclang`), and a shared FFmpeg 8 build (the `ffmpeg-n8.1-latest-win64-lgpl-shared-8.1.zip`
  archive from [BtbN/FFmpeg-Builds](https://github.com/BtbN/FFmpeg-Builds/releases)). Neither
  LLVM nor FFmpeg needs administrator rights: unpack them, for example to
  `%LOCALAPPDATA%\Programs\LLVM` and `%LOCALAPPDATA%\Programs\ffmpeg` (the LLVM installer's
  files can be unpacked with `msiexec /a LLVM-<version>-win64.msi /qn TARGETDIR=<dir>`), and
  set the user environment variables

  ```powershell
  [Environment]::SetEnvironmentVariable('FFMPEG_DIR', "$env:LOCALAPPDATA\Programs\ffmpeg", 'User')
  [Environment]::SetEnvironmentVariable('LIBCLANG_PATH', "$env:LOCALAPPDATA\Programs\LLVM\bin", 'User')
  ```

  Then add `%USERPROFILE%\.cargo\bin`, `%LOCALAPPDATA%\Programs\LLVM\bin` and
  `%LOCALAPPDATA%\Programs\ffmpeg\bin` (FFmpeg's DLLs, for `cargo run`) to your user `PATH`,
  and open a new terminal.

On Linux and Windows playback, and the seek bar's previews, are decoded in-process by
FFmpeg's libraries (`ffmpeg-next`, built against FFmpeg 8): each source is opened once, so
seeking and previews cost a seek rather than a new `ffmpeg` process and connection. On
Windows video is decoded on the GPU (D3D11VA), and scaled and converted to the image shown by
the GPU's video processor; `LUMIERE_PLAYER_HWDEC=none` decodes on the CPU instead. On Linux,
where it hasn't been tried yet, it is opt-in with `LUMIERE_PLAYER_HWDEC=auto`: VA-API (Intel,
AMD, or NVIDIA through `nvidia-vaapi-driver`), then CUDA, then VDPAU, with `scale_vaapi`
scaling and converting on the GPU where the driver can and `scale_cuda` only scaling. An
FFmpeg device name (`d3d11va`, `vaapi`, `cuda`, `vulkan`...) uses only that one. What the
device can't decode goes to the CPU. The
`ffmpeg` command itself is still used by yt-dlp; a copy already on the system is used,
otherwise install it from the app's preferences. The media keys and the system's now-playing
display work through MPRIS on Linux and the System Media Transport Controls on Windows.

To run it in development

```bash
cd frontend
cargo run
```

The bundle scripts write the finished packages to `frontend/dist/`. To build every Windows and
Linux package of the current version with one command, on Windows (from `cmd` or PowerShell)

```bat
cd frontend
script\bundle-all.cmd
```

or on x86_64 Linux

```bash
cd frontend
script/bundle-all.sh
```

| Name        | File in `dist/`                                |
| ----------- | ---------------------------------------------- |
| `win-zip`   | `Lumiere Player-<version>-x86_64.zip`          |
| `setup-exe` | `Lumiere Player-<version>-x86_64-setup.exe`    |
| `appimage`  | `Lumiere Player-<version>-x86_64.AppImage`     |
| `deb`       | `lumiere-player_<version>_amd64.deb`           |
| `rpm`       | `lumiere-player-<version>-1.x86_64.rpm`        |
| `flatpak`   | `lumiere-player-<version>-x86_64.flatpak`      |

Name one or more to build only those, for example `script/bundle-all.sh deb setup-exe`
(`setup-exe` also builds `win-zip`). `--check` only looks for the tools.

- On **Linux** everything is built in containers, so only Docker or Podman is needed. With
  `--no-container` the Linux packages are built with the tools of the computer instead. The
  Windows build downloads Microsoft's C runtime and Windows SDK libraries, under their license
  terms.
- On **Windows** the Windows packages are built with the tools of the computer (see below) and
  the Linux ones in a container, so Git for Windows and a running Docker Desktop are needed.

The first run also builds the container images, and takes much longer than later ones. The
scripts below build for one system each.

To build the final macOS app (`dist/Lumiere Player.app`), on a Mac; add `--dmg` to also get a
disk image

```bash
cd frontend
script/bundle-macos.sh
script/bundle-macos.sh --dmg
```

The bundle is ad-hoc signed, which is enough to run it on the machine that built it. To
distribute it, sign with your Developer ID

```bash
CODESIGN_IDENTITY="Developer ID Application: Your Name (TEAMID)" script/bundle-macos.sh --dmg
```

To build the Linux packages into `dist/`: an AppImage, a `.deb`, an `.rpm` and
a Flatpak bundle

```bash
cd frontend
script/bundle-linux.sh               # all four
script/bundle-linux.sh appimage deb  # only these
script/bundle-linux.sh --container   # in a container, needing only Docker or Podman
```

Without `--container`, on top of the build requirements, the `.deb` needs `dpkg-dev`, the `.rpm` needs `rpmbuild`
(`sudo apt install rpm`), and the Flatpak needs `flatpak` with its runtime

```bash
flatpak install --user flathub org.freedesktop.Platform//26.08
```

They differ in where FFmpeg comes from:

- the **AppImage** and the **`.rpm`** carry FFmpeg's libraries and what they link against
  (gathered by linuxdeploy), but not the base system libraries, so they need a distribution at
  least as new as the one they were built on. FFmpeg as distributions package it usually
  includes GPL parts (x264, x265...), which makes a package that bundles it GPL too; build
  against an LGPL FFmpeg if that matters.
- the **`.deb`** depends on the distribution's own FFmpeg packages, so it installs on the
  release it was built on, and on others with the same FFmpeg major version.
- the **Flatpak** uses the runtime's FFmpeg 8 and runs on any distribution with Flatpak. It
  keeps its own profile, in `~/.var/app/com.lolumi.lumiereplayer`.

```bash
sudo apt install ./dist/lumiere-player_<version>_amd64.deb
sudo dnf install ./dist/lumiere-player-<version>-1.x86_64.rpm
flatpak install --user dist/lumiere-player-<version>-x86_64.flatpak
```

Only the AppImage updates itself; the other packages link to the release page when there is a
new version. On x86_64 all of them need a CPU with AVX2 (2013 or later) for subtitle generation.

To build the Windows app, an installer (`dist\Lumiere Player-<version>-x86_64-setup.exe`) and
a portable `dist\Lumiere Player-<version>-x86_64.zip`, from `cmd` or PowerShell

```bat
cd frontend
script\bundle-windows.cmd
script\bundle-windows.cmd --portable-only
```

The installer is built with [Inno Setup](https://jrsoftware.org/isinfo.php) 6.3 or newer
(`winget install --id JRSoftware.InnoSetup -e`; set `ISCC` to the path of `ISCC.exe` if it is
somewhere unusual); with `--portable-only` it isn't needed. On Linux
`script/bundle-windows.sh` builds the same two files in a container.

The script uses `FFMPEG_DIR` and `LIBCLANG_PATH`, defaulting to the
`%LOCALAPPDATA%\Programs` locations above, and ships FFmpeg's DLLs and license next to
`Lumiere Player.exe`. The zip runs from wherever it is unpacked. The installer installs for the
current user, without administrator rights, so that the app can update itself in place. Neither
needs the Visual C++ redistributable, and neither is signed, so SmartScreen warns about them.
The app icon and version info are embedded in the exe by `build.rs`, which generates the `.ico` from
`assets/appIcon.png`. A first release build takes several minutes, because of the fat LTO
in the release profile.

Settings live in `~/Library/Application Support/lumiere-player-gpui` on macOS,
`~/.local/share/lumiere-player-gpui` on Linux and `%APPDATA%\lumiere-player-gpui` on Windows. On first launch the API url, storage url,
local media directory and ListenBrainz token are copied from the old Electron app if it is
installed; you will need to log in again. To run a second copy with its own profile (the
remote play port must differ too)

```bash
LUMIERE_PLAYER_DATA_DIR=/tmp/lumiere-test LUMIERE_PLAYER_REMOTE_PORT=4556 cargo run
```

To check the code

```bash
cd frontend
cargo check
cargo clippy
```

To make development build for mobile use expo doctor to check and make sure package are on the correct versions

```bash
pnpx expo-doctor
pnpx expo install --check
```

To test mobile

```bash
cd expo
pnpm start
```

Then to build you can run iOS, Android or both on EAS with commands below

```bash
cd expo
eas build --platform ios --profile development
eas build --platform android --profile development
eas build --profile development
```

To build final mobile app on EAS you can run iOS, Android or both with commands below

```bash
cd expo
eas build --platform ios --profile production
eas build --platform android --profile production
eas build --profile production
```

To run/build the app locally for Android or iOS you'll need Android Studio/XCode and you can run:

```bash
pnpm exec expo run:android
pnpm exec expo run:ios
```

Or you can use EAS local with Android Studio/XCode, with variant for a production/dev build similar to above:

```bash
eas build --local --platform ios --profile development
eas build --local --platform android --profile development
eas build --local --profile development
```

Simulator dev versions can be built with EAS too, remove --local to build with the cloud:

```bash
eas build --local --platform ios --profile ios-simulator
```

For Android you then need to convert the aab to apk and deploy (Use wireless debugging on device to get IP:port to connect):

```bash
adb connect IP:port
java -jar $ANDROID_HOME/bundletool.jar build-apks --bundle=/path/to/NameofEASaab.aab --output=lumiere_player.apks --connected-device
java -jar $ANDROID_HOME/bundletool.jar install-apks --apks=lumiere_player.apks
```

If you environment is not set on Windows then you may need to add to the Android line like so:

```powershell
$env:JAVA_HOME="C:\Program Files\Microsoft\jdk-17.0.15.6-hotspot"; $env:ANDROID_HOME="C:\Users\youruser\AppData\Local\Android\Sdk"; pnpm exec expo run:android
```

This will set the JAVA_HOME and ANDROID_HOME inline. Replace with your JDK location and Android SDK location.

### To deploy API to AWS with SST

Create a ~/.aws/credentials file

```bash
nano ~/.aws/credentials
```

Add credentials

```
[production]
aws_access_key_id = the-access-key-id
aws_secret_access_key = the-secret-key
```

In this case we added a profile to the stage production, but you could easily add more for different testing purposes

Use SST to deploy to AWS

```bash
cd api
pnpx sst deploy --stage production
```

Install SST providers if you get an error and the console says the Pulumi SDK has not been installed

```bash
pnpx sst install
```

### To remove AWS resources

```bash
cd api
sst remove --stage production
```
