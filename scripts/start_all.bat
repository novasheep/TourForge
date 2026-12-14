@echo off
setlocal
title Xiangjian - Start Local Services
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start_all.ps1"
set "START_RESULT=%ERRORLEVEL%"
echo.
pause
exit /b %START_RESULT%
