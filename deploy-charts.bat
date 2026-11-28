@echo off
setlocal
cd /d "%~dp0"

rem === Config (change here if needed) ===
if "%CHARTS_DIR%"=="" set "CHARTS_DIR=dist-charts"
if "%INCOMING_DIR%"=="" set "INCOMING_DIR=incoming"
if "%PAGES_PROJECT%"=="" set "PAGES_PROJECT=maxia-charts"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed.
  echo Install LTS from https://nodejs.org and try again.
  pause
  exit /b 1
)

if not exist "%INCOMING_DIR%" mkdir "%INCOMING_DIR%"

echo.
echo [1/2] Building %CHARTS_DIR%/manifest.json from %INCOMING_DIR%/ ...
node tools/build-manifest.mjs "%CHARTS_DIR%" --osz "%INCOMING_DIR%" --cors
if errorlevel 1 (
  echo [ERROR] build-manifest failed.
  pause
  exit /b 1
)

echo.
echo [2/2] Deploying %CHARTS_DIR%/ to Cloudflare Pages (%PAGES_PROJECT%) ...
call npx --yes wrangler pages deploy "%CHARTS_DIR%" --project-name "%PAGES_PROJECT%"
if errorlevel 1 (
  echo.
  echo [INFO] If not logged in yet, run: npx wrangler login
  pause
  exit /b 1
)

echo.
echo [DONE] Deployed to https://%PAGES_PROJECT%.pages.dev/
pause
