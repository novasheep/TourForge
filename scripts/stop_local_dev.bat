@echo off
chcp 65001 >nul
setlocal
title Stop Xiangjian Local Frontend and Backend

echo Checking local development ports 8012 and 5175...
set "FOUND_SERVER="

for /f "tokens=5" %%P in ('netstat -ano -p tcp ^| findstr /R /C:":8012 .*LISTENING"') do (
  if not "%%P"=="0" if not "%%P"=="4" (
    set "FOUND_SERVER=1"
    echo Stopping backend listener PID %%P...
    taskkill /PID %%P /T /F
  )
)

for /f "tokens=5" %%P in ('netstat -ano -p tcp ^| findstr /R /C:":5175 .*LISTENING"') do (
  if not "%%P"=="0" if not "%%P"=="4" (
    set "FOUND_SERVER=1"
    echo Stopping frontend listener PID %%P...
    taskkill /PID %%P /T /F
  )
)

if not defined FOUND_SERVER echo No local frontend or backend listeners were found.
echo.
echo Processed development ports 8012 and 5175. Other Python/Node services were not targeted.
pause
endlocal
