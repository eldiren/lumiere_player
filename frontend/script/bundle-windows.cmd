@echo off
rem Build the release binary and package it with FFmpeg's DLLs:
rem   script\bundle-windows.cmd [--portable-only] [--check]
rem into dist:
rem   Lumiere Player-<version>-x86_64.zip         portable folder
rem   Lumiere Player-<version>-x86_64-setup.exe   installer (not with --portable-only)
rem --check only looks for the tools.
rem Needs: Rust (MSVC toolchain), the MSVC build tools, LLVM (libclang, for ffmpeg-sys-next's
rem bindgen), a shared FFmpeg 8 build and, for the installer, Inno Setup 6.3 or newer.
rem FFMPEG_DIR, LIBCLANG_PATH and ISCC (the path of ISCC.exe) point at the last three.
setlocal enableextensions
cd /d "%~dp0.."

set "PORTABLE_ONLY="
set "CHECK_ONLY="
:args
if "%~1"=="" goto args_done
if "%~1"=="--portable-only" goto arg_portable
if "%~1"=="--check" goto arg_check
echo Unknown argument "%~1"; use --portable-only or --check. 1>&2
exit /b 2
:arg_portable
set "PORTABLE_ONLY=1"
shift
goto args
:arg_check
set "CHECK_ONLY=1"
shift
goto args
:args_done

if not defined FFMPEG_DIR set "FFMPEG_DIR=%LOCALAPPDATA%\Programs\ffmpeg"
if not defined LIBCLANG_PATH set "LIBCLANG_PATH=%LOCALAPPDATA%\Programs\LLVM\bin"
for %%I in ("%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" "%ProgramFiles%\Inno Setup 6\ISCC.exe") do if not defined ISCC if exist "%%~I" set "ISCC=%%~I"

if not exist "%FFMPEG_DIR%\include\libavcodec\avcodec.h" (
  echo FFmpeg development files not found in "%FFMPEG_DIR%"; set FFMPEG_DIR. 1>&2
  exit /b 1
)
if not exist "%LIBCLANG_PATH%\libclang.dll" (
  echo libclang.dll not found in "%LIBCLANG_PATH%"; set LIBCLANG_PATH. 1>&2
  exit /b 1
)
if defined PORTABLE_ONLY goto tools_done
if not defined ISCC goto no_iscc
if exist "%ISCC%" goto tools_done
:no_iscc
echo Inno Setup not found; install it with: winget install --id JRSoftware.InnoSetup -e 1>&2
echo Or set ISCC to the path of ISCC.exe, or pass --portable-only. 1>&2
exit /b 1
:tools_done
if defined CHECK_ONLY exit /b 0

set "VERSION="
for /f "tokens=2 delims==" %%v in ('findstr /b /c:"version = " Cargo.toml') do (
  if not defined VERSION set "VERSION=%%~v"
)
set "VERSION=%VERSION: =%"
set "VERSION=%VERSION:"=%"

set "RELEASE=%CD%\target\x86_64-pc-windows-msvc\release"
set "OUT=%RELEASE%\bundle"
set "APPDIR=%OUT%\Lumiere Player"
set "NAME=Lumiere Player-%VERSION%-x86_64"

rem Microsoft's C runtime is linked in, so the app starts on a PC without the Visual C++
rem redistributable; the CMake settings do the same for whisper.cpp, which is built for any CPU
rem with AVX2 rather than for this one.
set "CARGO_TARGET_DIR="
set "CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_RUSTFLAGS=-C target-feature=+crt-static"
set "CMAKE_POLICY_DEFAULT_CMP0091=NEW"
set "CMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded"
set "GGML_NATIVE=OFF"
for %%F in (SSE42 AVX AVX2 BMI2 FMA F16C) do set "GGML_%%F=ON"

cargo build --release --target x86_64-pc-windows-msvc || exit /b 1

rem Work files; finished packages move to dist.
if exist target\x86_64-pc-windows-msvc\release\bundle rmdir /s /q target\x86_64-pc-windows-msvc\release\bundle
mkdir "%APPDIR%" || exit /b 1
if not exist dist mkdir dist
copy /y "%RELEASE%\lumiere-player.exe" "%APPDIR%\Lumiere Player.exe" >nul || exit /b 1

rem FFmpeg is linked as DLLs; they ship beside the executable.
copy /y "%FFMPEG_DIR%\bin\*.dll" "%APPDIR%\" >nul || exit /b 1
if exist "%FFMPEG_DIR%\LICENSE.txt" copy /y "%FFMPEG_DIR%\LICENSE.txt" "%APPDIR%\FFmpeg-LICENSE.txt" >nul

powershell -NoProfile -Command "Compress-Archive -Path '%APPDIR%' -DestinationPath '%OUT%\%NAME%.zip'" || exit /b 1
move /y "%OUT%\%NAME%.zip" dist\ >nul || exit /b 1
echo Built dist\%NAME%.zip
if defined PORTABLE_ONLY exit /b 0

rem The icon build.rs made for the executable; an older build may have left one too.
set "ICON="
for /f "delims=" %%i in ('powershell -NoProfile -Command "(Get-ChildItem '%RELEASE%\build' -Recurse -Filter appIcon.ico | Sort-Object LastWriteTime | Select-Object -Last 1).FullName"') do set "ICON=%%i"
if not defined ICON (
  echo build.rs made no appIcon.ico. 1>&2
  exit /b 1
)
"%ISCC%" /Qp "/DAppVersion=%VERSION%" "/DAppDir=%APPDIR%" "/DIcon=%ICON%" "/O%OUT%" "/F%NAME%-setup" resources\windows\installer.iss || exit /b 1
move /y "%OUT%\%NAME%-setup.exe" dist\ >nul || exit /b 1
echo Built dist\%NAME%-setup.exe
