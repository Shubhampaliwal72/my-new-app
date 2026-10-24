!macro customInstall
  DetailPrint "Configuring Windows Firewall rules for ${PRODUCT_NAME}..."
  ; Remove any existing rules with same names to prevent duplicates
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="${PRODUCT_NAME} Backend UDP 8888"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="${PRODUCT_NAME} Backend TCP 8889"'
  ; Inbound allow rule for UDP 8888 scoped to the backend exe for Private and Public profiles
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="${PRODUCT_NAME} Backend UDP 8888" dir=in action=allow protocol=UDP localport=8888 program="$INSTDIR\resources\backend\messenger-backend.exe" profile=private,public'
  ; Inbound allow rule for TCP 8889 scoped to the backend exe for Private and Public profiles
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="${PRODUCT_NAME} Backend TCP 8889" dir=in action=allow protocol=TCP localport=8889 program="$INSTDIR\resources\backend\messenger-backend.exe" profile=private,public'
!macroend

!macro customUnInstall
  DetailPrint "Removing Windows Firewall rules for ${PRODUCT_NAME}..."
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="${PRODUCT_NAME} Backend UDP 8888"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="${PRODUCT_NAME} Backend TCP 8889"'
!macroend
