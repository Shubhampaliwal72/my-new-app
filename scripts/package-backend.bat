@echo off
REM ==========================================
REM  Packaging Lymora LAN Go Backend (Windows)
REM ==========================================

setlocal enabledelayedexpansion

cd /d "%~dp0..\backend-go"

echo [1/2] Compiling native Windows Go backend executable...
go build -o messenger-backend.exe main.go
if %errorlevel% neq 0 (
    echo Go build failed!
    exit /b %errorlevel%
)

echo [2/2] Staging executable to Electron extraResources...
if not exist "%~dp0..\electron\resources\backend" mkdir "%~dp0..\electron\resources\backend"
copy /y messenger-backend.exe "%~dp0..\electron\resources\backend\messenger-backend.exe"

echo ==========================================
echo  Go Backend Packaging Complete!
echo  Binary: electron\resources\backend\messenger-backend.exe
echo ==========================================
pause
