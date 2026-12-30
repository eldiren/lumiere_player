#!/bin/bash
# Build every Windows and Linux package into dist, on Windows or on x86_64 Linux:
#   script/bundle-all.sh [format...] [--check] [--no-container]
#   script\bundle-all.cmd [format...] [--check]          from cmd or PowerShell
# Formats: win-zip setup-exe appimage deb rpm flatpak (default: all; setup-exe also builds
# win-zip).
#
# On Linux everything is built in containers, so only Docker or Podman is needed;
# --no-container builds the Linux packages with this computer's own tools. On Windows the
# Windows packages use this computer's tools and the Linux ones a container (Docker Desktop).
# --check only looks for the tools. The macOS packages need a Mac: script/bundle-macos.sh.
set -euo pipefail
# shellcheck source=script/lib/common.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

WINDOWS=0
SETUP=0
LINUX=()
CONTAINER=(--container)
CHECK_ONLY=0

for arg in "$@"; do
  case "$arg" in
    win-zip) WINDOWS=1 ;;
    setup-exe) WINDOWS=1; SETUP=1 ;;
    appimage | deb | rpm | flatpak) LINUX+=("$arg") ;;
    --check) CHECK_ONLY=1 ;;
    --no-container) CONTAINER=() ;;
    *)
      echo "Unknown argument '$arg'; use win-zip, setup-exe, appimage, deb, rpm, flatpak," \
        "--check or --no-container." >&2
      exit 2 ;;
  esac
done
if [ "$WINDOWS" = 0 ] && [ ${#LINUX[@]} -eq 0 ]; then
  WINDOWS=1
  SETUP=1
  LINUX=(appimage deb rpm flatpak)
fi

if on_windows; then
  [ ${#CONTAINER[@]} -gt 0 ] || die "on Windows the Linux packages can only be built in a container"
elif [ "$(uname -sm)" != "Linux x86_64" ]; then
  die "this script runs on Windows and x86_64 Linux; on a Mac use script/bundle-macos.sh"
fi

WINDOWS_ARGS=()
if [ "$SETUP" = 0 ]; then WINDOWS_ARGS=(--portable-only); fi

# ${array[@]+...}: an empty array counts as unset in older versions of bash.
bundle_windows() {
  if on_windows; then
    MSYS_NO_PATHCONV=1 cmd.exe /d /c 'script\bundle-windows.cmd' \
      ${WINDOWS_ARGS[@]+"${WINDOWS_ARGS[@]}"} "$@"
  else
    bash script/bundle-windows.sh ${WINDOWS_ARGS[@]+"${WINDOWS_ARGS[@]}"} "$@"
  fi
}
bundle_linux() {
  bash script/bundle-linux.sh ${CONTAINER[@]+"${CONTAINER[@]}"} "${LINUX[@]}" "$@"
}

# Everything missing is reported now rather than after the first long build.
ok=1
if [ "$WINDOWS" = 1 ]; then bundle_windows --check || ok=0; fi
if [ ${#LINUX[@]} -gt 0 ]; then bundle_linux --check || ok=0; fi
[ "$ok" = 1 ] || die "something is missing (see above); nothing was built"
if [ "$CHECK_ONLY" = 1 ]; then echo "All the tools are there."; exit 0; fi

EXPECTED=()
if [ "$WINDOWS" = 1 ]; then EXPECTED+=("Lumiere Player-$VERSION-x86_64.zip"); fi
if [ "$SETUP" = 1 ]; then EXPECTED+=("Lumiere Player-$VERSION-x86_64-setup.exe"); fi
for format in ${LINUX[@]+"${LINUX[@]}"}; do
  case "$format" in
    appimage) EXPECTED+=("Lumiere Player-$VERSION-x86_64.AppImage") ;;
    deb) EXPECTED+=("lumiere-player_${VERSION}_amd64.deb") ;;
    rpm) EXPECTED+=("lumiere-player-$VERSION-1.x86_64.rpm") ;;
    flatpak) EXPECTED+=("lumiere-player-$VERSION-x86_64.flatpak") ;;
  esac
done

# One system failing doesn't stop the other. They take turns: both use every core.
STARTED=$(date +%s)
if [ "$WINDOWS" = 1 ]; then bundle_windows || echo "The Windows build failed." >&2; fi
if [ ${#LINUX[@]} -gt 0 ]; then bundle_linux || echo "The Linux build failed." >&2; fi

# A package from an earlier run is left alone, but doesn't count as built.
step "Packages of Lumiere Player $VERSION"
failed=0
for name in "${EXPECTED[@]}"; do
  if [ -s "$DIST/$name" ] && [ "$(stat -c %Y "$DIST/$name")" -ge "$STARTED" ]; then
    echo "  OK      dist/$name ($(du -h "$DIST/$name" | cut -f1))"
  else
    echo "  FAILED  $name"
    failed=1
  fi
done
exit "$failed"
