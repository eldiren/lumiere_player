#!/bin/bash
# Build the release binary and package it. With no arguments, every format:
#   script/bundle-linux.sh [appimage] [deb] [rpm] [flatpak] [--container] [--check]
# into dist:
#   appimage -> Lumiere Player-<version>-<arch>.AppImage
#   deb      -> lumiere-player_<version>_<arch>.deb
#   rpm      -> lumiere-player-<version>-1.<arch>.rpm
#   flatpak  -> lumiere-player-<version>-<arch>.flatpak
# --container builds in a container that has every tool, so only Docker or Podman is needed
# (it also works from Git Bash on Windows). --check only looks for the tools.
set -euo pipefail
# shellcheck source=script/lib/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

APP_ID=com.lolumi.lumiereplayer
FLATPAK_RUNTIME=org.freedesktop.Platform
FLATPAK_BRANCH=26.08
SUMMARY="Audio and video player"

CONTAINER=0
CHECK_ONLY=0
NAMED=()
for arg in "$@"; do
  case "$arg" in
    --container) CONTAINER=1 ;;
    --check) CHECK_ONLY=1 ;;
    appimage | deb | rpm | flatpak) NAMED+=("$arg") ;;
    *)
      echo "Unknown argument '$arg'; use appimage, deb, rpm, flatpak, --container or --check." >&2
      exit 2 ;;
  esac
done
[ ${#NAMED[@]} -gt 0 ] || NAMED=(appimage deb rpm flatpak)
set -- "${NAMED[@]}"

if [ "$CONTAINER" = 1 ]; then
  if [ "$CHECK_ONLY" = 1 ]; then container_engine >/dev/null; exit 0; fi
  run_in_container linux script/bundle-linux.sh "$@"
  exit
fi
[ "$(uname -s)" = Linux ] || die "outside Linux this only works with --container"

FORMATS=" $* "
wants() { [[ "$FORMATS" == *" $1 "* ]]; }

# Everything missing is reported now rather than after a ten minute build.
MISSING=()
for format in "$@"; do
  case "$format" in
    appimage) ;;
    deb)
      command -v dpkg-deb >/dev/null && command -v dpkg-shlibdeps >/dev/null ||
        MISSING+=("deb: dpkg-deb and dpkg-shlibdeps (apt install dpkg-dev)") ;;
    rpm)
      command -v rpmbuild >/dev/null ||
        MISSING+=("rpm: rpmbuild (apt install rpm, or dnf install rpm-build)") ;;
    flatpak)
      if ! command -v flatpak >/dev/null; then
        MISSING+=("flatpak: flatpak (apt or dnf install flatpak)")
      elif ! flatpak info "$FLATPAK_RUNTIME//$FLATPAK_BRANCH" >/dev/null 2>&1; then
        MISSING+=("flatpak: its runtime (flatpak install --user flathub $FLATPAK_RUNTIME//$FLATPAK_BRANCH)")
      fi ;;
  esac
done
if [ ${#MISSING[@]} -gt 0 ]; then
  printf 'Missing for %s\n' "${MISSING[@]}" >&2
  echo "Install those, or name only the formats you want." >&2
  exit 1
fi
if [ "$CHECK_ONLY" = 1 ]; then exit 0; fi

ARCH=$(uname -m)
OUT="${TARGET:?}/release/bundle" # work files; finished packages move to dist
APPDIR="$OUT/Lumiere Player.AppDir"
APPIMAGE="$OUT/Lumiere Player-$VERSION-$ARCH.AppImage"
TOOL="$OUT/appimagetool-$ARCH.AppImage"
DEPLOY="$OUT/linuxdeploy-$ARCH.AppImage"

BIN="$TARGET/release/lumiere-player"
BUILT=()

# whisper.cpp otherwise compiles for this machine's CPU (-march=native), and the packages
# crash with an illegal instruction on older ones. AVX2 is its own default for builds meant
# to be shared. A copy already built the other way isn't rebuilt by itself.
export GGML_NATIVE=OFF
if [ "$ARCH" = x86_64 ]; then
  export GGML_SSE42=ON GGML_AVX=ON GGML_AVX2=ON GGML_BMI2=ON GGML_FMA=ON GGML_F16C=ON
fi
if grep -qs '^GGML_NATIVE:BOOL=ON' "$TARGET"/release/build/whisper-rs-sys-*/out/build/CMakeCache.txt; then
  cargo clean --release -p whisper-rs-sys
fi

cargo build --release
mkdir -p "$OUT" "$DIST"

# A finished package: into dist.
finish() {
  mv -f "$1" "$DIST/"
  BUILT+=("dist/${1##*/}")
}

# The launcher entry: desktop_entry <icon name>
desktop_entry() {
  cat <<DESKTOP
[Desktop Entry]
Type=Application
Name=Lumiere Player
Comment=$SUMMARY
Exec=lumiere-player %U
Icon=$1
Categories=AudioVideo;Audio;Video;Player;
Terminal=false
StartupWMClass=lumiere-player
DESKTOP
}

# The launcher entry and icon under a prefix: install_desktop <prefix> <name>
install_desktop() {
  install -d "$1/share/applications"
  desktop_entry "$2" > "$1/share/applications/$2.desktop"
  chmod 644 "$1/share/applications/$2.desktop"
  # The same artwork the macOS bundle uses.
  install -Dm644 assets/appIcon.png "$1/share/icons/hicolor/512x512/apps/$2.png"
}

# The binary with FFmpeg's libraries, and what they pull in, beside it: what the AppImage
# and the rpm ship.
build_appdir() {
  rm -rf "$APPDIR"
  install -Dm755 "$BIN" "$APPDIR/usr/bin/lumiere-player"
  install_desktop "$APPDIR/usr" lumiere-player

  # linuxdeploy leaves out what every distribution has (glibc, the graphics stack...) and
  # points the binary's rpath at usr/lib.
  if [ ! -x "$DEPLOY" ]; then
    curl -fL -o "$DEPLOY" \
      "https://github.com/linuxdeploy/linuxdeploy/releases/download/continuous/linuxdeploy-$ARCH.AppImage"
    chmod +x "$DEPLOY"
  fi
  "$DEPLOY" --appimage-extract-and-run --appdir "$APPDIR" \
    --executable "$APPDIR/usr/bin/lumiere-player"
}

build_appimage() {
  # linuxdeploy leaves links here; writing through them would replace what they point at.
  rm -f "$APPDIR"/{AppRun,.DirIcon,lumiere-player.desktop,lumiere-player.png}
  cp assets/appIcon.png "$APPDIR/lumiere-player.png"
  ln -s lumiere-player.png "$APPDIR/.DirIcon"
  { desktop_entry lumiere-player; echo "X-AppImage-Version=$VERSION"; } \
    > "$APPDIR/lumiere-player.desktop"
  cat > "$APPDIR/AppRun" <<'APPRUN'
#!/bin/sh
exec "$(dirname "$(readlink -f "$0")")/usr/bin/lumiere-player" "$@"
APPRUN
  chmod +x "$APPDIR/AppRun"

  if [ ! -x "$TOOL" ]; then
    curl -fL -o "$TOOL" \
      "https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-$ARCH.AppImage"
    chmod +x "$TOOL"
  fi

  # The tool is itself an AppImage; extract-and-run spares it needing FUSE.
  rm -f "$APPIMAGE"
  ARCH=$ARCH "$TOOL" --appimage-extract-and-run "$APPDIR" "$APPIMAGE"
  finish "$APPIMAGE"
}

# Uses the distribution's own FFmpeg, so it installs on the release it was built on and on
# later ones with the same FFmpeg major version.
build_deb() {
  local arch root work deb depends
  arch=$(dpkg --print-architecture)
  work="$OUT/deb"
  root="$work/root"
  deb="$OUT/lumiere-player_${VERSION}_$arch.deb"

  rm -rf "$work"
  install -Dm755 "$BIN" "$root/usr/bin/lumiere-player"
  install_desktop "$root/usr" lumiere-player

  # dpkg-shlibdeps names the packages the binary links to, with their versions. It insists
  # on a source package around it.
  mkdir -p "$work/debian"
  printf 'Source: lumiere-player\n\nPackage: lumiere-player\nArchitecture: any\n' \
    > "$work/debian/control"
  depends=$(cd "$work" && dpkg-shlibdeps -O root/usr/bin/lumiere-player |
    sed -n 's/^shlibs:Depends=//p')
  [ -n "$depends" ] || { echo "dpkg-shlibdeps found no dependencies" >&2; exit 1; }

  # The Vulkan and Wayland libraries are loaded at run time, so nothing above sees them.
  mkdir -p "$root/DEBIAN"
  cat > "$root/DEBIAN/control" <<CONTROL
Package: lumiere-player
Version: $VERSION
Architecture: $arch
Maintainer: Logiciel Lumiere
Installed-Size: $(du -sk "$root/usr" | cut -f1)
Depends: $depends, libvulkan1, libwayland-client0
Recommends: mesa-vulkan-drivers | vulkan-icd
Section: video
Priority: optional
Homepage: https://github.com/eldiren/lumiere_player
Description: $SUMMARY
 Plays local and remote audio and video, with playlists, notes and ratings.
CONTROL

  rm -f "$deb"
  dpkg-deb --root-owner-group --build "$root" "$deb"
  rm -rf "$work"
  finish "$deb"
}

# Carries the AppImage's libraries, privately: Fedora's own FFmpeg leaves out H.264 and
# HEVC, and the distributions that use rpm disagree on its version.
build_rpm() {
  local work root private rpm
  work="$OUT/rpm"
  root="$work/root"
  rpm="lumiere-player-$VERSION-1.$ARCH.rpm"

  rm -rf "$work"
  mkdir -p "$root/usr/lib/lumiere-player" "$root/usr/bin"
  cp -a "$APPDIR/usr/bin" "$APPDIR/usr/lib" "$root/usr/lib/lumiere-player/"
  # The rpath follows the link back to the binary's real folder.
  ln -s ../lib/lumiere-player/bin/lumiere-player "$root/usr/bin/lumiere-player"
  install_desktop "$root/usr" lumiere-player

  # rpm finds the system libraries needed by itself; the private ones are neither asked of
  # the system nor offered to it.
  private=$(find "$root/usr/lib/lumiere-player/lib" -name '*.so*' -printf '%f\n' |
    sed 's/[.+]/[&]/g' | paste -sd'|')
  cat > "$work/lumiere-player.spec" <<SPEC
%global debug_package %{nil}
%global __os_install_post %{nil}
%global _build_id_links none
%global __provides_exclude_from ^/usr/lib/lumiere-player/.*\$
%global __requires_exclude ^($private)([(].*)?\$

Name: lumiere-player
Version: $VERSION
Release: 1
Summary: $SUMMARY
License: LicenseRef-Proprietary
URL: https://github.com/eldiren/lumiere_player
Requires: libvulkan.so.1()(64bit)
Requires: libwayland-client.so.0()(64bit)

%description
Plays local and remote audio and video, with playlists, notes and ratings.

%install
mkdir -p %{buildroot}
cp -a "$root/." %{buildroot}/

%files
/usr/bin/lumiere-player
/usr/lib/lumiere-player
/usr/share/applications/lumiere-player.desktop
/usr/share/icons/hicolor/512x512/apps/lumiere-player.png
SPEC

  rpmbuild -bb --quiet --define "_topdir $work" --define "_rpmdir $work/out" \
    --define "_rpmfilename $rpm" --define "_binary_payload w19.zstdio" \
    --define "_buildhost localhost" \
    "$work/lumiere-player.spec"
  finish "$work/out/$rpm"
  rm -rf "$work"
}

# The runtime brings FFmpeg 8, and its codecs-extra extension H.264 and HEVC, so only the
# binary goes in.
build_flatpak() {
  local work dir repo flatpak unresolved
  work="$OUT/flatpak"
  dir="$work/app"
  flatpak="$OUT/lumiere-player-$VERSION-$ARCH.flatpak"

  rm -rf "$work"
  mkdir -p "$work"
  # The runtime stands in for the SDK: nothing is compiled in here.
  flatpak build-init "$dir" "$APP_ID" "$FLATPAK_RUNTIME" "$FLATPAK_RUNTIME" "$FLATPAK_BRANCH"
  install -Dm755 "$BIN" "$dir/files/bin/lumiere-player"
  install_desktop "$dir/files" "$APP_ID"

  # A build machine with another FFmpeg, or a newer glibc than the runtime's, makes a binary
  # that can't start there.
  unresolved=$(flatpak build "$dir" ldd /app/bin/lumiere-player 2>&1 | grep 'not found' || true)
  if [ -n "$unresolved" ]; then
    printf 'The binary does not run on %s %s:\n%s\n' \
      "$FLATPAK_RUNTIME" "$FLATPAK_BRANCH" "$unresolved" >&2
    exit 1
  fi

  # The media folder can be anywhere, hence the whole host filesystem. The bus names are the
  # media controls (now_playing.rs) and the screen blanking inhibitors (wake_lock.rs).
  flatpak build-finish "$dir" --command=lumiere-player \
    --share=network --share=ipc --socket=wayland --socket=fallback-x11 \
    --socket=pulseaudio --device=dri --filesystem=host \
    "--own-name=org.mpris.MediaPlayer2.$APP_ID.*" \
    --talk-name=org.freedesktop.ScreenSaver \
    --talk-name=org.freedesktop.PowerManagement \
    --talk-name=org.xfce.ScreenSaver

  # Not in the target folder: flatpak refuses to write a repository on a nearly full disk.
  repo=$(mktemp -d)
  flatpak build-export "$repo" "$dir" stable
  rm -f "$flatpak"
  flatpak build-bundle --runtime-repo=https://dl.flathub.org/repo/flathub.flatpakrepo \
    "$repo" "$flatpak" "$APP_ID" stable
  rm -rf "$work" "${repo:?}"
  finish "$flatpak"
}

if wants deb; then build_deb; fi
if wants flatpak; then build_flatpak; fi
if wants appimage || wants rpm; then build_appdir; fi
if wants rpm; then build_rpm; fi
if wants appimage; then build_appimage; fi

for package in "${BUILT[@]}"; do
  echo "Built $package ($(du -sh "$package" | cut -f1))"
done
