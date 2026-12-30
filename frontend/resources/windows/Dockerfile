# Build image of script/bundle-windows.sh: builds the Windows packages on Linux, for the same
# x86_64-pc-windows-msvc target as a build on Windows.
#
#   - clang-cl, lld-link and llvm-rc stand in for Microsoft's compiler, linker and rc.exe
#   - cargo-xwin fetches Microsoft's C runtime and Windows SDK libraries on the first build
#   - Wine runs the two Windows programs needed: the shader compiler (script/lib/hlsl-compile
#     with Microsoft's d3dcompiler_47.dll) and Inno Setup
#
# Microsoft's files come under the license terms of Visual Studio and the Windows SDK;
# building with this image accepts them.
FROM ubuntu:24.04

ARG RUST_VERSION
ARG LLVM_VERSION=20
ARG CARGO_XWIN_VERSION=0.25.0
ARG INNO_VERSION=6.4.3
ARG WINSDK_VERSION=10.0.26100.4188
ARG FFMPEG_BUILD=ffmpeg-n8.1-latest-win64-lgpl-shared-8.1

ENV DEBIAN_FRONTEND=noninteractive WINEDEBUG=-all
# Inno Setup's compiler is a 32-bit program, so Wine needs its 32-bit half too.
RUN dpkg --add-architecture i386 && apt-get update && apt-get install -y --no-install-recommends \
        build-essential pkg-config curl ca-certificates unzip zip cmake ninja-build \
        "clang-${LLVM_VERSION}" "clang-tools-${LLVM_VERSION}" "libclang-${LLVM_VERSION}-dev" \
        "lld-${LLVM_VERSION}" "llvm-${LLVM_VERSION}" \
        wine wine64 wine32:i386 xvfb xauth \
    && rm -rf /var/lib/apt/lists/*

ENV RUSTUP_HOME=/opt/rustup
RUN export CARGO_HOME=/opt/cargo \
    && curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \
        | sh -s -- -y --no-modify-path --profile minimal \
            --default-toolchain "${RUST_VERSION}" --target x86_64-pc-windows-msvc \
    && /opt/cargo/bin/cargo install --locked --version "${CARGO_XWIN_VERSION}" cargo-xwin \
    && rm -rf /opt/cargo/registry /opt/cargo/git \
    && chmod -R a+rX /opt/rustup /opt/cargo

# The shader compiler library; only this file of the Windows SDK package is kept.
RUN mkdir -p /opt/d3dcompiler \
    && curl -fsSL -o /tmp/sdk.zip \
        "https://api.nuget.org/v3-flatcontainer/microsoft.windows.sdk.cpp/${WINSDK_VERSION}/microsoft.windows.sdk.cpp.${WINSDK_VERSION}.nupkg" \
    && unzip -q -j /tmp/sdk.zip 'c/Redist/D3D/x64/d3dcompiler_47.dll' -d /opt/d3dcompiler \
    && rm /tmp/sdk.zip

# Installed once here; the compiler then runs from any Wine prefix. /ALLUSERS because a
# per-user installation fails under Wine.
RUN curl -fsSL -o /tmp/innosetup.exe \
        "https://github.com/jrsoftware/issrc/releases/download/is-$(echo "${INNO_VERSION}" | tr . _)/innosetup-${INNO_VERSION}.exe" \
    && export WINEPREFIX=/tmp/wine \
    && xvfb-run -a sh -c "wine /tmp/innosetup.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /ALLUSERS '/DIR=C:\\innosetup' && wineserver -w" \
    && cp -r /tmp/wine/drive_c/innosetup /opt/innosetup \
    && test -s /opt/innosetup/ISCC.exe \
    && rm -rf /tmp/wine /tmp/innosetup.exe \
    && chmod -R a+rX /opt/innosetup

RUN curl -fsSL -o /tmp/ffmpeg.zip \
        "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/${FFMPEG_BUILD}.zip" \
    && unzip -q /tmp/ffmpeg.zip -d /opt \
    && mv "/opt/${FFMPEG_BUILD}" /opt/ffmpeg \
    && rm /tmp/ffmpeg.zip \
    && chmod -R a+rX /opt/ffmpeg

ENV ISCC=/opt/innosetup/ISCC.exe FFMPEG_DIR=/opt/ffmpeg LIBCLANG_PATH=/usr/lib/llvm-${LLVM_VERSION}/lib
ENV PATH=/opt/cargo/bin:/usr/lib/llvm-${LLVM_VERSION}/bin:${PATH}
WORKDIR /src
