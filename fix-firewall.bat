@echo off
setlocal
net session >nul 2>nul
if errorlevel 1 (
    echo Right-click this file and choose Run as administrator.
    pause
    exit /b 1
)
REM Prefer an explicit path, then the installed app, then this unpacked build.
set "lymora_backend=%~1"
if not defined lymora_backend if exist "%LOCALAPPDATA%\Programs\Lymora LAN\resources\backend\messenger-backend.exe" set "lymora_backend=%LOCALAPPDATA%\Programs\Lymora LAN\resources\backend\messenger-backend.exe"
if not defined lymora_backend if exist "%LOCALAPPDATA%\Programs\lymoralan-desktop\resources\backend\messenger-backend.exe" set "lymora_backend=%LOCALAPPDATA%\Programs\lymoralan-desktop\resources\backend\messenger-backend.exe"
if not defined lymora_backend if exist "%ProgramFiles%\Lymora LAN\resources\backend\messenger-backend.exe" set "lymora_backend=%ProgramFiles%\Lymora LAN\resources\backend\messenger-backend.exe"
if not defined lymora_backend if exist "%~dp0resources\backend\messenger-backend.exe" set "lymora_backend=%~dp0resources\backend\messenger-backend.exe"
if not defined lymora_backend if exist "%~dp0win-unpacked\resources\backend\messenger-backend.exe" set "lymora_backend=%~dp0win-unpacked\resources\backend\messenger-backend.exe"
if not defined lymora_backend if exist "%~dp0backend-go\messenger-backend.exe" set "lymora_backend=%~dp0backend-go\messenger-backend.exe"
if not defined lymora_backend goto missing
if not exist "%lymora_backend%" goto missing
for %%F in ("%lymora_backend%") do if /I not "%%~nxF"=="messenger-backend.exe" goto missing
netsh advfirewall firewall delete rule name="Lymora LAN TCP Messaging" >nul 2>&1
netsh advfirewall firewall delete rule name="Lymora LAN UDP Discovery" >nul 2>&1
netsh advfirewall firewall delete rule name="Lymora LAN Outbound TCP" >nul 2>&1
netsh advfirewall firewall delete rule name="Lymora LAN Outbound UDP" >nul 2>&1
netsh advfirewall firewall add rule name="Lymora LAN TCP Messaging" dir=in action=allow protocol=TCP program="%lymora_backend%" profile=private remoteip=LocalSubnet >nul
if errorlevel 1 goto failed
netsh advfirewall firewall add rule name="Lymora LAN UDP Discovery" dir=in action=allow protocol=UDP program="%lymora_backend%" profile=private remoteip=LocalSubnet >nul
if errorlevel 1 goto failed
echo Lymora is allowed on private local networks, including fallback ports.
echo If you use another installation, prefer the firewall action inside Lymora Settings.
pause
exit /b 0
:missing
echo Open Lymora Settings and choose Allow through Windows Firewall.
echo This helper could not identify the backend. No firewall permission was added.
pause
exit /b 1
:failed
echo Windows could not update the firewall. Try the firewall action in Lymora Settings.
pause
exit /b 1
