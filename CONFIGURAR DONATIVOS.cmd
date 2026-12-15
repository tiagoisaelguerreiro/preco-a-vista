@echo off
setlocal
cd /d "%~dp0" || exit /b 1
node "scripts\configurar-apoio.mjs"
if errorlevel 1 (pause & exit /b 1)
pause
