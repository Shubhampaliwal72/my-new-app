@echo off
REM ==========================================
REM  Packaging Lymora LAN Go Backend (Windows)
REM ==========================================

setlocal enabledelayedexpansion

cd /d "%~dp0..\backend-go"

echo [1/2] Checking native Windows Go backend executable...
where go >nul 2>nul
if %errorlevel% equ 0 (
    echo Compiling Go backend with stripped symbols (-s -w -trimpath)...
    go build -ldflags="-s -w" -trimpath -o messenger-backend.exe main.go
) else (
    echo Go compiler not in PATH, using precompiled messenger-backend.exe...
)
if not exist messenger-backend.exe (
    echo messenger-backend.exe not found!
    exit /b 1
)

echo [2/2] Staging executable to Electron extraResources...
if not exist "%~dp0..\electron\resources\backend" mkdir "%~dp0..\electron\resources\backend"
copy /y messenger-backend.exe "%~dp0..\electron\resources\backend\messenger-backend.exe"

echo ==========================================
echo  Go Backend Packaging Complete!
echo  Binary: electron\resources\backend\messenger-backend.exe
echo ==========================================
pause
