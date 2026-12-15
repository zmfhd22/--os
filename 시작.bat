@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 센터 인포데스크 OS 를 시작합니다. 이 창을 닫으면 프로그램이 멈춥니다.
node server.js
pause
