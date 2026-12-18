@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20.19 or newer is required. Please install it from https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo [1/3] Installing dependencies...
  call npm install
  if errorlevel 1 goto :failed
)

if not exist "dist\index.html" (
  echo [2/3] Building Calradia Atelier...
  call npm run build
  if errorlevel 1 goto :failed
)

if not exist "public\packs\appearance.json" (
  echo [3/3] Installing resource packs from release\ ...
  call npm run packs:install
  if errorlevel 1 (
    echo.
    echo Resource packs are missing. Put the appearance and equipment ZIPs in release\ and run start.cmd again.
    pause
    exit /b 1
  )
)

echo Starting Calradia Atelier at http://127.0.0.1:4178/ ...
call npm start
exit /b %errorlevel%

:failed
echo.
echo Startup failed. See the messages above.
pause
exit /b 1
