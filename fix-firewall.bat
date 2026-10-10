@echo off
setlocal
:: Ensure administrator privileges
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo ====================================================================
    echo [IMPORTANT] Administrator Privileges Required!
    echo ====================================================================
    echo.
    echo Please RIGHT-CLICK this 'fix-firewall.bat' file and select:
    echo    "Run as administrator"
    echo.
    echo ====================================================================
    pause
    exit /b 1
)

echo ====================================================================
echo   Lymora LAN Messenger - Windows Firewall Auto-Configurator
echo ====================================================================
echo.
echo Opening ports for LAN Messenger communication...

echo [1/4] Allowing Inbound TCP 8889 (Direct Messaging)...
netsh advfirewall firewall delete rule name="Lymora LAN TCP Messaging" >nul 2>&1
netsh advfirewall firewall add rule name="Lymora LAN TCP Messaging" dir=in action=allow protocol=TCP localport=8889 profile=any >nul 2>&1

echo [2/4] Allowing Inbound UDP 8888 (Peer Discovery)...
netsh advfirewall firewall delete rule name="Lymora LAN UDP Discovery" >nul 2>&1
netsh advfirewall firewall add rule name="Lymora LAN UDP Discovery" dir=in action=allow protocol=UDP localport=8888 profile=any >nul 2>&1

echo [3/4] Allowing Outbound TCP 8889...
netsh advfirewall firewall delete rule name="Lymora LAN Outbound TCP" >nul 2>&1
netsh advfirewall firewall add rule name="Lymora LAN Outbound TCP" dir=out action=allow protocol=TCP localport=8889 profile=any >nul 2>&1

echo [4/4] Allowing Outbound UDP 8888...
netsh advfirewall firewall delete rule name="Lymora LAN Outbound UDP" >nul 2>&1
netsh advfirewall firewall add rule name="Lymora LAN Outbound UDP" dir=out action=allow protocol=UDP localport=8888 profile=any >nul 2>&1

echo.
echo ====================================================================
echo   SUCCESS! Windows Firewall rules added successfully!
echo   TCP 8889 and UDP 8888 are now allowed for all network profiles.
echo.
echo   You can now send and receive messages in Lymora LAN Messenger!
echo ====================================================================
echo.
pause
