!macro customInstall
  ; Network/firewall consent is requested by first-run setup, not the installer.
!macroend

!macro customUnInstall
  DetailPrint "Removing Windows Firewall rules for ${PRODUCT_NAME}..."
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="${PRODUCT_NAME} Backend UDP 8888"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="${PRODUCT_NAME} Backend TCP 8889"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="${PRODUCT_NAME} TCP Messaging"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="${PRODUCT_NAME} UDP Discovery"'
!macroend
