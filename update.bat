@echo off
cd /d "%~dp0"
if not exist "update\" (
  echo [ERROR] "update" folder not found. Unzip the update package into this folder first.
  pause
  exit /b 1
)
echo Stopping server...
taskkill /F /IM node.exe >nul 2>nul
timeout /t 2 /nobreak >nul
for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set TS=%%i
mkdir "backups\pre-update-%TS%" >nul 2>nul
copy /Y "data\center.db*" "backups\pre-update-%TS%\" >nul 2>nul
copy /Y "public\index.html" "backups\pre-update-%TS%\index.html.old" >nul 2>nul
echo Applying update...
xcopy "update\*" "." /E /Y /I >nul
if errorlevel 1 (
  echo [ERROR] Copy failed. Data was backed up in backups\pre-update-%TS%
  pause
  exit /b 1
)
rmdir /S /Q "update"
echo Update applied. Backup: backups\pre-update-%TS%
echo Restarting server...
start "Center OS server" "%~dp0start.bat"
timeout /t 3 /nobreak >nul
