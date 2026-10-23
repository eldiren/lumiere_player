@echo off
rem Build the release binary and stage it with FFmpeg's DLLs in a portable folder and .zip.
rem   script\bundle-windows.cmd   -> target\release\bundle\Lumiere Player\
rem                                  target\release\bundle\Lumiere Player-<version>-x86_64.zip
rem Needs: Rust (MSVC toolchain), the MSVC build tools, LLVM (libclang, for ffmpeg-sys-next's
rem bindgen) and a shared FFmpeg 8 build. FFMPEG_DIR and LIBCLANG_PATH point at the last two.
setlocal enableextensions
cd /d "%~dp0.."

if not defined FFMPEG_DIR set "FFMPEG_DIR=%LOCALAPPDATA%\Programs\ffmpeg"
if not defined LIBCLANG_PATH set "LIBCLANG_PATH=%LOCALAPPDATA%\Programs\LLVM\bin"
if not exist "%FFMPEG_DIR%\include\libavcodec\avcodec.h" (
  echo FFmpeg development files not found in "%FFMPEG_DIR%"; set FFMPEG_DIR. 1>&2
  exit /b 1
)
if not exist "%LIBCLANG_PATH%\libclang.dll" (
  echo libclang.dll not found in "%LIBCLANG_PATH%"; set LIBCLANG_PATH. 1>&2
  exit /b 1
)

for /f "tokens=2 delims==" %%v in ('findstr /b /c:"version = " Cargo.toml') do (
  if not defined VERSION set "VERSION=%%~v"
)
set "VERSION=%VERSION: =%"
set "VERSION=%VERSION:"=%"

set "OUT=target\release\bundle"
set "APPDIR=%OUT%\Lumiere Player"
set "ZIP=%OUT%\Lumiere Player-%VERSION%-x86_64.zip"

cargo build --release || exit /b 1

if exist "%APPDIR%" rmdir /s /q "%APPDIR%"
mkdir "%APPDIR%" || exit /b 1
copy /y target\release\lumiere-player.exe "%APPDIR%\Lumiere Player.exe" >nul || exit /b 1

rem FFmpeg is linked as DLLs; they ship beside the executable.
copy /y "%FFMPEG_DIR%\bin\*.dll" "%APPDIR%\" >nul || exit /b 1
if exist "%FFMPEG_DIR%\LICENSE.txt" copy /y "%FFMPEG_DIR%\LICENSE.txt" "%APPDIR%\FFmpeg-LICENSE.txt" >nul

if exist "%ZIP%" del /q "%ZIP%"
powershell -NoProfile -Command "Compress-Archive -Path '%APPDIR%' -DestinationPath '%ZIP%'" || exit /b 1

echo Built %APPDIR%
echo Built %ZIP%
