@echo off
setlocal enabledelayedexpansion

echo ===================================================
echo   Lymora LAN Messenger - Windows Executable Builder
echo ===================================================
echo.

cd /d "%~dp0"

REM Step 1: Check Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not installed or not in PATH!
    echo Please install Node.js from https://nodejs.org
    pause
    exit /b 1
)

REM Step 2: Install root dependencies if node_modules/vite is missing
if not exist "node_modules\vite" (
    echo [1/5] Installing root frontend dependencies (Vite, React 19)...
    call npm install
    if %errorlevel% neq 0 (
        echo [ERROR] Failed to install root dependencies!
        pause
        exit /b %errorlevel%
    )
) else (
    echo [1/5] Root dependencies already installed.
)

REM Step 3: Build the frontend bundle
echo [2/5] Building React frontend production bundle (Vite)...
call npm run build
if %errorlevel% neq 0 (
    echo [ERROR] Frontend build failed!
    pause
    exit /b %errorlevel%
)

REM Step 4: Recompile or verify Go backend
echo [3/5] Checking Go backend executable...
where go >nul 2>nul
if %errorlevel% equ 0 (
    echo Compiling Go backend with installed go compiler...
    cd backend-go
    set GOOS=windows
    set GOARCH=amd64
    go build -o messenger-backend.exe main.go
    cd ..
) else (
    echo Go compiler not in PATH, using precompiled backend-go\messenger-backend.exe...
)

REM Verify that messenger-backend.exe exists
if not exist "backend-go\messenger-backend.exe" (
    echo [ERROR] backend-go\messenger-backend.exe not found!
    pause
    exit /b 1
)

REM Step 5: Stage backend to electron
echo [4/5] Staging backend binary into Electron resources...
if not exist "electron\resources\backend" mkdir "electron\resources\backend"
copy /y "backend-go\messenger-backend.exe" "electron\resources\backend\messenger-backend.exe" >nul

REM Step 6: Install Electron dependencies and package .exe
echo [5/5] Installing Electron dependencies and building Windows installer...
cd electron
call npm install
if %errorlevel% neq 0 (
    echo [ERROR] Failed to install Electron dependencies!
    pause
    exit /b %errorlevel%
)

call npm run dist:win
if %errorlevel% neq 0 (
    echo [ERROR] Electron packaging failed!
    pause
    exit /b %errorlevel%
)

cd ..

echo.
echo ===================================================
echo   SUCCESS! Windows Executables Created!
echo ===================================================
echo.
echo Installer location:
echo   %~dp0electron\dist-installer\Lymora-LAN-Setup-1.0.0.exe
echo.
echo Portable (.exe) location:
echo   %~dp0electron\dist-installer\Lymora LAN 1.0.0.exe
echo.
echo You can copy this .exe to both computers and start chatting!
echo ===================================================
pause
