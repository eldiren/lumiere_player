#!/bin/bash
# Build the Windows packages on Linux, in a container, so only Docker or Podman is needed:
#   script/bundle-windows.sh [--portable-only] [--check]
# into dist:
#   Lumiere Player-<version>-x86_64.zip         portable folder
#   Lumiere Player-<version>-x86_64-setup.exe   installer (not with --portable-only)
# --check only looks for the container engine. On Windows use script\bundle-windows.cmd.
set -euo pipefail
# shellcheck source=script/lib/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

PORTABLE_ONLY=0
CHECK_ONLY=0
for arg in "$@"; do
  case "$arg" in
    --portable-only) PORTABLE_ONLY=1 ;;
    --check) CHECK_ONLY=1 ;;
    *) echo "Unknown argument '$arg'; use --portable-only or --check." >&2; exit 2 ;;
  esac
done

[ "$(uname -sm)" = "Linux x86_64" ] ||
  die "this script runs on x86_64 Linux; on Windows use script\\bundle-windows.cmd"

if [ -z "${IN_CONTAINER:-}" ]; then
  if [ "$CHECK_ONLY" = 1 ]; then container_engine >/dev/null; exit 0; fi
  run_in_container windows script/bundle-windows.sh "$@"
  exit
fi

TRIPLE=x86_64-pc-windows-msvc
RELEASE="$TARGET/$TRIPLE/release"
OUT="$RELEASE/bundle" # work files; finished packages move to dist
APPDIR="$OUT/Lumiere Player"
SHADERS="$OUT/shaders"
NAME="Lumiere Player-$VERSION-x86_64"
export WINEPREFIX="$TARGET/wine"

rm -rf "${TARGET:?}/$TRIPLE/release/bundle"
mkdir -p "$APPDIR" "$SHADERS" "$DIST" "$WINEPREFIX"

# GPUI's shaders, compiled from its own source with the library fxc.exe is built on.
compile_shaders() {
  local crate modules module pair entry source name
  step "Compiling GPUI's shaders"
  cargo fetch --locked --target "$TRIPLE"
  crate=$(cargo metadata --format-version 1 --locked --filter-platform "$TRIPLE" |
    grep -o '"manifest_path":"[^"]*/gpui-pre-windows-[^/"]*/Cargo.toml"' |
    sed 's/^"manifest_path":"//; s/\/Cargo.toml"$//')
  [ -f "$crate/src/shaders.hlsl" ] || die "GPUI's Windows shaders are not where they were"
  modules=$(sed -n '/let modules = \[/,/\];/p' "$crate/build.rs" | grep -o '"[a-z_]*"' | tr -d '"')
  [ -n "$modules" ] || die "could not read the list of shaders from $crate/build.rs"

  cargo xwin build --release --locked --target "$TRIPLE" \
    --manifest-path script/lib/hlsl-compile/Cargo.toml --target-dir "$TARGET/hlsl-compile"
  cp "$TARGET/hlsl-compile/$TRIPLE/release/hlsl-compile.exe" \
    /opt/d3dcompiler/d3dcompiler_47.dll "$crate"/src/*.hlsl "$SHADERS/"

  export SHADERS_BYTES="$SHADERS/shaders_bytes.rs"
  : > "$SHADERS_BYTES"
  for module in $modules emoji_rasterization; do
    source=shaders.hlsl
    if [ "$module" = emoji_rasterization ]; then source=color_text_raster.hlsl; fi
    for pair in vertex:vs fragment:ps; do
      entry="${module}_${pair%:*}"
      (cd "$SHADERS" && WINEDLLOVERRIDES="mscoree,mshtml=;d3dcompiler_47=n" \
        wine hlsl-compile.exe "${pair#*:}_4_1" "$entry" "$entry.cso" "$source") ||
        die "the shader $entry did not compile"
      [ "$(head -c 4 "$SHADERS/$entry.cso")" = DXBC ] || die "no usable shader $entry"
      name=$(echo "${entry}_bytes" | tr '[:lower:]' '[:upper:]')
      echo "const $name: &[u8] = include_bytes!(\"$SHADERS/$entry.cso\");" >> "$SHADERS_BYTES"
    done
  done
}
compile_shaders

step "Building Lumiere Player $VERSION for Windows"
# Microsoft's C runtime is linked in, so the app starts on a PC without the Visual C++
# redistributable. The CMake settings do the same for whisper.cpp.
export CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_RUSTFLAGS="-C target-feature=+crt-static"
export CMAKE_POLICY_DEFAULT_CMP0091=NEW CMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded
# whisper.cpp for any CPU with AVX2, as in the Linux packages.
export GGML_NATIVE=OFF
export GGML_SSE42=ON GGML_AVX=ON GGML_AVX2=ON GGML_BMI2=ON GGML_FMA=ON GGML_F16C=ON
# Microsoft ships its libraries without their debug info; /ignore keeps lld from listing that.
RUSTC_WRAPPER="$ROOT/script/lib/rustc-with-shaders.sh" \
  cargo xwin rustc --release --locked --target "$TRIPLE" -- -C link-arg=/ignore:4099

# FFmpeg is linked as DLLs; they ship beside the executable.
cp "$RELEASE/lumiere-player.exe" "$APPDIR/Lumiere Player.exe"
cp "$FFMPEG_DIR"/bin/*.dll "$APPDIR/"
cp "$FFMPEG_DIR/LICENSE.txt" "$APPDIR/FFmpeg-LICENSE.txt"

step "Packaging"
(cd "$OUT" && zip -q -r -X "$NAME.zip" "Lumiere Player")
mv -f "$OUT/$NAME.zip" "$DIST/"
echo "Built dist/$NAME.zip ($(du -sh "$DIST/$NAME.zip" | cut -f1))"
if [ "$PORTABLE_ONLY" = 1 ]; then exit 0; fi

# The icon build.rs made for the executable; an older build may have left one too.
icon=$(find "$RELEASE/build" -name appIcon.ico -printf '%T@ %p\n' | sort -n | tail -1 | cut -d' ' -f2-)
[ -n "$icon" ] || die "build.rs made no appIcon.ico"
wine "$ISCC" /Qp "/DAppVersion=$VERSION" "/DAppDir=$(winepath -w "$APPDIR")" \
  "/DIcon=$(winepath -w "$icon")" "/O$(winepath -w "$OUT")" "/F$NAME-setup" \
  "$(winepath -w "$ROOT/resources/windows/installer.iss")" || die "Inno Setup failed"
chmod 644 "$OUT/$NAME-setup.exe"
mv -f "$OUT/$NAME-setup.exe" "$DIST/"
echo "Built dist/$NAME-setup.exe ($(du -sh "$DIST/$NAME-setup.exe" | cut -f1))"
