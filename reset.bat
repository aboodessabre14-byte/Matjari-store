@echo off
title Matjari reset
cd /d "%~dp0"
echo This will DELETE all accounts, orders and chats and restore the default stock.
choice /m "Continue"
if errorlevel 2 exit /b
del /q matjari-data.json 2^>nul
echo Done. Now run start.bat and register as owner again.
pause
