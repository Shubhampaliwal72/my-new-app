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
    echo Please install Node.js 22.14+ from https://nodejs.org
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
cd frontend
call npm install
if errorlevel 1 exit /b 1
call npm run lint
if errorlevel 1 exit /b 1
call npm run build
if errorlevel 1 exit /b 1
cd ..
if not exist "frontend\dist\index.html" exit /b 1

REM Step 3: Compile Go backend for windows/amd64
echo [3/5] Compiling native Go backend for Windows (amd64)...
node scripts\build-backend.cjs
if errorlevel 1 exit /b 1
node scripts\stage-backend.cjs
if errorlevel 1 exit /b 1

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
echo    %~dp0electron\dist-installer\Lymora LAN-Setup-1.0.0.exe
echo.
echo 2. Unpacked Folder (Run directly without installing):
echo    %~dp0electron\dist-installer\win-unpacked\
echo    (Note: keep all .dll files and resources together in this folder!)
echo.
echo 3. Firewall Helper:
echo    %~dp0electron\dist-installer\fix-firewall.bat
echo    (If messages time out, right-click and "Run as administrator" on both PCs)
echo.
echo Distribute Lymora LAN-Setup-1.0.0.exe to your second PC on the same LAN network.
echo ===================================================
pause
