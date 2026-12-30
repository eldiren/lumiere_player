# Shared by the bundle scripts; sourced, not executed. Must work with bash 3.2 (macOS).
# shellcheck shell=bash
# shellcheck disable=SC2034  # used by the scripts that source this file

cd "$(dirname "${BASH_SOURCE[0]}")/../.." || exit
umask 022 # the packages keep the modes of the folders made here

ROOT=$PWD
# Finished packages go to dist; everything on the way there stays in cargo's target folder.
DIST="$ROOT/dist"
TARGET=${CARGO_TARGET_DIR:-$ROOT/target}
VERSION=$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)
# The Rust toolchain of the build containers.
CONTAINER_RUST=1.99.0

step() { printf '\n==> %s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

on_windows() { case "$(uname -s)" in MINGW* | MSYS*) true ;; *) false ;; esac }

# Prints the container engine to use, or stops when there is none that works.
container_engine() {
  local engine=${CONTAINER_ENGINE:-}
  if [ -z "$engine" ]; then
    if command -v docker >/dev/null; then engine=docker; else engine=podman; fi
  fi
  command -v "$engine" >/dev/null ||
    die "Docker or Podman is needed (apt install docker.io, or Docker Desktop on Windows)"
  "$engine" info >/dev/null 2>&1 ||
    die "$engine is installed but not usable: is it running, and may this user use it?"
  echo "$engine"
}

# run_in_container <linux|windows> <script> [arguments]: builds the image described by
# resources/<system>/Dockerfile and runs the script in it, with this folder as /src.
run_in_container() {
  local system=$1 script=$2 engine image src=$ROOT context="$ROOT/resources/$1"
  local cache=/src/target/container args
  shift 2
  engine=$(container_engine)
  image="lumiere-player-build-$system"
  if on_windows; then
    # The engine wants Windows paths for this computer and Unix ones for the container.
    src=$(cygpath -m "$src")
    context=$(cygpath -m "$context")
    export MSYS_NO_PATHCONV=1
  fi

  step "Preparing the container image $image"
  "$engine" build -t "$image" --build-arg "RUST_VERSION=$CONTAINER_RUST" "$context"

  mkdir -p "$ROOT/target/container" "$DIST"
  args=(--rm -v "$src:/src" -w /src -e IN_CONTAINER=1 -e USER=builder
    -e "HOME=$cache/home" -e "CARGO_HOME=$cache/cargo" -e "CARGO_TARGET_DIR=$cache/$system")
  if on_windows; then
    # Windows folders are slow in a container, so the build lives in a volume.
    args+=(-v "lumiere-player-build:$cache")
  elif [ "$engine" = podman ]; then
    args+=(--userns=keep-id)
  else
    args+=(--user "$(id -u):$(id -g)")
  fi
  # flatpak sandboxes its build steps, which an ordinary container doesn't allow.
  if [ "$system" = linux ]; then args+=(--privileged); fi

  step "Running $script $* in the container"
  # shellcheck disable=SC2016  # expanded by the shell in the container
  "$engine" run "${args[@]}" "$image" \
    bash -c 'mkdir -p "$HOME" && exec bash "$@"' bash "$script" "$@"
}
