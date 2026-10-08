#!/bin/bash
# Build the release binary and wrap it in "Lumiere Player.app" (and optionally a .dmg).
#   script/bundle-macos.sh          -> target/release/bundle/Lumiere Player.app
#   script/bundle-macos.sh --dmg    -> also target/release/bundle/Lumiere Player-<version>-<arch>.dmg
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)
ARCH=$(uname -m)
OUT=target/release/bundle
APP="$OUT/Lumiere Player.app"

cargo build --release

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp target/release/lumiere-player "$APP/Contents/MacOS/Lumiere Player"

# App icon: the same artwork the Electron build uses, as an .icns.
ICONSET=$(mktemp -d)/appIcon.iconset
mkdir -p "$ICONSET"
for size in 16 32 128 256 512; do
  sips -z $size $size assets/appIcon.png --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  [ $double -le 512 ] && sips -z $double $double assets/appIcon.png --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/appIcon.icns"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Lumiere Player</string>
  <key>CFBundleDisplayName</key><string>Lumiere Player</string>
  <key>CFBundleExecutable</key><string>Lumiere Player</string>
  <key>CFBundleIdentifier</key><string>com.lolumi.lumiereplayer.native</string>
  <key>CFBundleIconFile</key><string>appIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.entertainment</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSHumanReadableCopyright</key><string>Copyright © 2026 Logiciel Lumiere</string>
  <key>NSLocalNetworkUsageDescription</key><string>Lumiere Player lets your phone control playback over the local network.</string>
  <key>NSBonjourServices</key><array><string>_lumiereplayer._tcp</string></array>
</dict>
</plist>
PLIST

# Ad-hoc signature so the bundle runs locally; sign with a Developer ID to distribute.
codesign --force --sign "${CODESIGN_IDENTITY:--}" "$APP"

echo "Built $APP ($(du -sh "$APP" | cut -f1))"

if [ "${1:-}" = "--dmg" ]; then
  DMG="$OUT/Lumiere Player-$VERSION-$ARCH.dmg"
  rm -f "$DMG"
  # Stage the app next to an Applications shortcut so it can be dragged across to install.
  STAGE="$(mktemp -d)"
  cp -R "$APP" "$STAGE/"
  ln -s /Applications "$STAGE/Applications"
  hdiutil create -quiet -volname "Lumiere Player" -srcfolder "$STAGE" -ov -format UDZO "$DMG"
  rm -rf "$STAGE"
  echo "Built $DMG ($(du -sh "$DMG" | cut -f1))"
fi
