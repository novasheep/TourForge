@echo off
chcp 65001 >nul
setlocal
title Start Xiangjian Local Frontend and Backend

set "PROJECT_ROOT=%~dp0"
set "PYTHON_EXE=E:\Environment\Anaconda\envs\city\python.exe"
set "BACKEND_DIR=%PROJECT_ROOT%backend"
set "FRONTEND_DIR=%PROJECT_ROOT%frontend-react"

if not exist "%PYTHON_EXE%" goto no_python
if not exist "%BACKEND_DIR%\app\main.py" goto no_backend
if not exist "%FRONTEND_DIR%\package.json" goto no_frontend
if not exist "%FRONTEND_DIR%\node_modules" goto no_dependencies
where npm >nul 2>nul
if errorlevel 1 goto no_npm

echo Opening backend and frontend terminals...
start "Xiangjian Backend 8012" cmd /k "cd /d ""%BACKEND_DIR%"" && ""%PYTHON_EXE%"" -m uvicorn app.main:app --host 127.0.0.1 --port 8012"
timeout /t 2 /nobreak >nul
start "Xiangjian Frontend 5175" cmd /k "cd /d ""%FRONTEND_DIR%"" && npm.cmd run dev -- --host 127.0.0.1 --port 5175 --strictPort"
echo.
echo Backend: http://127.0.0.1:8012
echo Frontend: http://localhost:5175
echo If a port is already in use, stop the previous service first.
goto done

:no_python
echo [ERROR] Python was not found: "%PYTHON_EXE%"
goto failed
:no_backend
echo [ERROR] Backend entry point was not found: "%BACKEND_DIR%\app\main.py"
goto failed
:no_frontend
echo [ERROR] Frontend project was not found: "%FRONTEND_DIR%\package.json"
goto failed
:no_dependencies
echo [ERROR] Frontend dependencies are missing. Run npm install in frontend-react first.
goto failed
:no_npm
echo [ERROR] npm was not found. Install Node.js 20 or newer first.
:failed
pause
endlocal
exit /b 1
:done
endlocal
