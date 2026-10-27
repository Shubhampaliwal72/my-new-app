@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
    echo Node.js 22.14+ is required. Install it from https://nodejs.org
    if not defined CI pause
    exit /b 1
)
call npm run build:desktop -- %*
set "build_result=%errorlevel%"
if not defined CI pause
exit /b %build_result%
