@echo off
rem Build every Windows and Linux package into dist: runs bundle-all.sh, which documents the
rem arguments, with the bash of Git for Windows (not the one of WSL).
setlocal DisableDelayedExpansion
set "GIT_BASH="
set "GIT_FOLDER="
for %%G in (git.exe) do set "GIT_FOLDER=%%~dp$PATH:G"
if defined GIT_FOLDER for %%B in ("%GIT_FOLDER%..\bin\bash.exe" "%GIT_FOLDER%..\..\bin\bash.exe") do if not defined GIT_BASH if exist "%%~fB" set "GIT_BASH=%%~fB"
if not defined GIT_BASH if exist "%ProgramFiles%\Git\bin\bash.exe" set "GIT_BASH=%ProgramFiles%\Git\bin\bash.exe"
if not defined GIT_BASH (
  echo Git for Windows is missing; install it with: winget install --id Git.Git -e 1>&2
  exit /b 1
)
"%GIT_BASH%" "%~dp0bundle-all.sh" %*
exit /b %ERRORLEVEL%
