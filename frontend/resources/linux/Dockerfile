# Build image of script/bundle-linux.sh --container.
#
# The base decides where the packages run: the .deb needs this release's FFmpeg 8, and the
# AppImage and .rpm a glibc at least as new as this one's.
FROM ubuntu:26.04

ARG RUST_VERSION
ARG FLATPAK_BRANCH=26.08

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential clang libclang-dev cmake pkg-config curl ca-certificates file \
        libfontconfig-dev libfreetype-dev libxcb1-dev libx11-xcb-dev libxkbcommon-dev \
        libxkbcommon-x11-dev libwayland-dev libasound2-dev libssl-dev libzstd-dev \
        libvulkan-dev libavformat-dev libavcodec-dev libavutil-dev libswscale-dev \
        libswresample-dev libavfilter-dev libavdevice-dev \
        dpkg-dev rpm flatpak \
    && rm -rf /var/lib/apt/lists/*

RUN flatpak remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo \
    && flatpak install -y --noninteractive flathub "org.freedesktop.Platform//${FLATPAK_BRANCH}"

ENV RUSTUP_HOME=/opt/rustup
RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \
        | CARGO_HOME=/opt/cargo sh -s -- -y --no-modify-path --profile minimal \
            --default-toolchain "${RUST_VERSION}" \
    && chmod -R a+rX /opt/rustup /opt/cargo

ENV PATH=/opt/cargo/bin:${PATH}
WORKDIR /src
