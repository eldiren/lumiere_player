#!/bin/bash
# Build the release binary and wrap it in an AppImage.
#   script/bundle-linux.sh    -> target/release/bundle/Lumiere Player-<version>-<arch>.AppImage
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)
ARCH=$(uname -m)
OUT=target/release/bundle
APPDIR="$OUT/Lumiere Player.AppDir"
APPIMAGE="$OUT/Lumiere Player-$VERSION-$ARCH.AppImage"
TOOL="$OUT/appimagetool-$ARCH.AppImage"
DEPLOY="$OUT/linuxdeploy-$ARCH.AppImage"

cargo build --release

rm -rf "$APPDIR"
mkdir -p "$APPDIR/usr/bin" "$APPDIR/usr/share/applications" \
  "$APPDIR/usr/share/icons/hicolor/512x512/apps"
cp target/release/lumiere-player "$APPDIR/usr/bin/lumiere-player"

# App icon: the same artwork the macOS bundle uses.
cp assets/appIcon.png "$APPDIR/usr/share/icons/hicolor/512x512/apps/lumiere-player.png"
cp assets/appIcon.png "$APPDIR/lumiere-player.png"
ln -s lumiere-player.png "$APPDIR/.DirIcon"

cat > "$APPDIR/lumiere-player.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Lumiere Player
Comment=Audio and video player
Exec=lumiere-player %U
Icon=lumiere-player
Categories=AudioVideo;Audio;Video;Player;
Terminal=false
StartupWMClass=lumiere-player
X-AppImage-Version=$VERSION
DESKTOP
cp "$APPDIR/lumiere-player.desktop" "$APPDIR/usr/share/applications/"

# FFmpeg's libraries, and what they pull in, beside the binary. linuxdeploy leaves out what
# every distribution has (glibc, the graphics stack...) and points the binary's rpath at
# usr/lib.
if [ ! -x "$DEPLOY" ]; then
  curl -fL -o "$DEPLOY" \
    "https://github.com/linuxdeploy/linuxdeploy/releases/download/continuous/linuxdeploy-$ARCH.AppImage"
  chmod +x "$DEPLOY"
fi
"$DEPLOY" --appimage-extract-and-run --appdir "$APPDIR" \
  --executable "$APPDIR/usr/bin/lumiere-player"

# linuxdeploy leaves AppRun as a link to the binary; writing through it would replace it.
rm -f "$APPDIR/AppRun"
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

echo "Built $APPIMAGE ($(du -sh "$APPIMAGE" | cut -f1))"
