#!/bin/bash
# RUSTC_WRAPPER of script/bundle-windows.sh. gpui-pre-windows' build script compiles its
# shaders only when it runs on Windows; built from Linux, the crate would miss the file it
# includes. This puts it there just before the crate is compiled.
set -euo pipefail
case " $* " in
  *" --crate-name gpui_windows "*) cp "$SHADERS_BYTES" "$OUT_DIR/shaders_bytes.rs" ;;
esac
exec "$@"
