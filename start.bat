@echo off
REM Run Maintenance Pro in this window (close the window or press Ctrl+C to stop).
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js is not installed. Download the LTS version from https://nodejs.org then run this file again.
  echo.
  pause
  exit /b 1
)
node server\index.js %*
pause
