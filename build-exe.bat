@echo off
setlocal enabledelayedexpansion

echo ===================================================
echo   Lymora LAN Messenger - Full Production EXE Builder
echo ===================================================
echo.

cd /d "%~dp0"

REM Step 0: Check Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [FATAL ERROR] Node.js is not installed or not found in system PATH!
    echo Please install Node.js 18+ from https://nodejs.org
    pause
    exit /b 1
)

REM Step 1: Clean old packaging artifacts
echo [1/5] Cleaning old electron\dist-installer directory...
if exist "electron\dist-installer" (
    rmdir /s /q "electron\dist-installer" 2>nul
    if exist "electron\dist-installer" (
        echo [WARNING] Could not fully remove old dist-installer. Close any running Lymora LAN instances.
    )
)

REM Step 2: Build frontend production bundle
echo [2/5] Building React + Tailwind frontend production bundle...
if exist "frontend\package.json" (
    cd frontend
    echo   Installing frontend dependencies...
    call npm install
    if %errorlevel% neq 0 (
        echo [FATAL ERROR] Failed to run 'npm install' inside /frontend!
        cd ..
        pause
        exit /b 1
    )
    echo   Compiling frontend bundle with Vite...
    call npm run build
    if %errorlevel% neq 0 (
        echo [FATAL ERROR] 'npm run build' failed inside /frontend!
        cd ..
        pause
        exit /b 1
    )
    cd ..
) else (
    echo   Installing root frontend dependencies...
    call npm install
    if %errorlevel% neq 0 (
        echo [FATAL ERROR] Failed to run 'npm install' in project root!
        pause
        exit /b 1
    )
    echo   Compiling root frontend bundle with Vite...
    call npm run build
    if %errorlevel% neq 0 (
        echo [FATAL ERROR] Frontend build failed!
        pause
        exit /b 1
    )
)

REM Ensure frontend/dist/index.html is present
if not exist "frontend\dist\index.html" (
    if exist "dist\index.html" (
        echo   Mirroring dist to frontend\dist...
        mkdir "frontend\dist" 2>nul
        xcopy /e /y /i "dist" "frontend\dist" >nul
    )
)

if not exist "frontend\dist\index.html" (
    echo [FATAL ERROR] frontend\dist\index.html was not generated!
    pause
    exit /b 1
)
echo [PASS] Frontend bundle verified at: frontend\dist\index.html

REM Step 3: Compile Go backend for windows/amd64
echo [3/5] Compiling native Go backend for Windows (amd64)...
where go >nul 2>nul
if %errorlevel% equ 0 (
    cd backend-go
    set GOOS=windows
    set GOARCH=amd64
    echo   Running: go build -ldflags="-s -w" -trimpath -o messenger-backend.exe main.go
    go build -ldflags="-s -w" -trimpath -o messenger-backend.exe main.go
    if %errorlevel% neq 0 (
        echo [FATAL ERROR] Go compilation failed!
        cd ..
        pause
        exit /b 1
    )
    cd ..
) else (
    echo   [NOTICE] Go compiler not found in PATH. Checking for precompiled binary...
)

if not exist "backend-go\messenger-backend.exe" (
    echo [FATAL ERROR] backend-go\messenger-backend.exe not found!
    echo Please install Go from https://golang.org and run this script again.
    pause
    exit /b 1
)
echo [PASS] Windows backend binary verified: backend-go\messenger-backend.exe

REM Step 4: Copy backend binary into electron/resources/backend
echo [4/5] Staging messenger-backend.exe into electron\resources\backend...
if not exist "electron\resources\backend" mkdir "electron\resources\backend"
copy /y "backend-go\messenger-backend.exe" "electron\resources\backend\messenger-backend.exe" >nul
if %errorlevel% neq 0 (
    echo [FATAL ERROR] Failed to copy backend binary into electron\resources\backend\
    pause
    exit /b 1
)
if not exist "electron\resources\backend\messenger-backend.exe" (
    echo [FATAL ERROR] electron\resources\backend\messenger-backend.exe is missing after copy!
    pause
    exit /b 1
)
echo [PASS] Staged backend verified: electron\resources\backend\messenger-backend.exe

REM Step 5: Install Electron dependencies and package installer
echo [5/5] Building Electron Windows Installer (electron-builder)...
cd electron
call npm install
if %errorlevel% neq 0 (
    echo [FATAL ERROR] Failed to run 'npm install' in electron folder!
    cd ..
    pause
    exit /b 1
)

call npm run dist:win
if %errorlevel% neq 0 (
    echo [FATAL ERROR] Electron packaging failed!
    cd ..
    pause
    exit /b 1
)
cd ..

if exist "fix-firewall.bat" (
    copy /y "fix-firewall.bat" "electron\dist-installer\fix-firewall.bat" >nul 2>&1
    if exist "electron\dist-installer\win-unpacked" (
        copy /y "fix-firewall.bat" "electron\dist-installer\win-unpacked\fix-firewall.bat" >nul 2>&1
    )
)

echo.
echo ===================================================
echo   BUILD SUCCESSFUL! Windows Installer Created:
echo ===================================================
echo.
echo 1. NSIS Setup Wizard Installer (Recommended):
echo    %~dp0electron\dist-installer\Lymora-LAN-Setup-1.0.0.exe
echo.
echo 2. Unpacked Folder (Run directly without installing):
echo    %~dp0electron\dist-installer\win-unpacked\
echo    (Note: keep all .dll files and resources together in this folder!)
echo.
echo 3. Firewall Helper:
echo    %~dp0electron\dist-installer\fix-firewall.bat
echo    (If messages time out, right-click and "Run as administrator" on both PCs)
echo.
echo Distribute Lymora-LAN-Setup-1.0.0.exe to your second PC on the same LAN network.
echo ===================================================
pause
