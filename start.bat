@echo off
title Matjari
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download it from https://nodejs.org ^(LTS^) then run this file again.
  pause
  exit /b
)
if not exist node_modules (
  echo Installing... first run only
  call npm install
)
start "" http://localhost:3000
echo Matjari is running. Close this window to stop it.
node server.js
pause
