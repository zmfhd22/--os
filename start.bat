@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or the PC was not restarted after install.
  echo Install LTS from https://nodejs.org then restart this PC and run again.
  pause
  exit /b 1
)
for /f "tokens=1 delims=." %%a in ('node -p "process.versions.node"') do set MAJ=%%a
echo Node.js major version: %MAJ%
if %MAJ% LSS 22 (
  echo [ERROR] Node.js 22 or newer is required. Please install the latest LTS.
  pause
  exit /b 1
)
echo Starting server. Do NOT close this window.
:loop
node server.js
if %errorlevel%==42 (
  echo Restarting after update...
  timeout /t 2 /nobreak >nul
  goto loop
)
echo.
echo Server stopped. See the message above.
pause
