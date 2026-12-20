@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "PORT=5173"
set "EDITOR_URL=http://127.0.0.1:%PORT%/editors/curves.html"
set "GAME_URL=http://127.0.0.1:%PORT%/"

echo ============================================================
echo  Kitbash Web - Curve Editor
echo ============================================================
echo.

powershell -NoProfile -Command "$ErrorActionPreference='SilentlyContinue'; try { $c=(Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173/editors/curves.html' -TimeoutSec 2).Content; if ($c -match 'curves-editor') { exit 0 } else { exit 1 } } catch { exit 1 }"
if %ERRORLEVEL% EQU 0 (
  echo [INFO] Dev server is already running on port 5173.
  echo.
  echo   Editor : %EDITOR_URL%
  echo   Game   : %GAME_URL%
  echo.
  echo This window can be closed; the existing server stays running.
  pause >nul
  exit /b 0
)

echo [INFO] Starting dev server on port 5173...
echo.
echo   Editor : %EDITOR_URL%
echo   Game   : %GAME_URL%
echo.
echo Keep this window open while using the editor. Press Ctrl+C or close it to stop the server.
echo.
npx vite --host 0.0.0.0 --port %PORT% --strictPort

echo.
echo [WARN] Dev server exited. Port 5173 may be occupied by another process.
pause
