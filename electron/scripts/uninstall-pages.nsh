Var LymoraRemoveData
Var LymoraRemoveDataField
Var LymoraCleanupFile
Var LymoraCleanupAccount

!macro customUnInit
  StrCpy $LymoraRemoveData ${BST_UNCHECKED}
  ReadEnvStr $LymoraCleanupAccount USERNAME
  InitPluginsDir
  StrCpy $LymoraCleanupFile "$PLUGINSDIR\lymora-uninstall-cleanup.ps1"
  CopyFiles /SILENT "$INSTDIR\resources\uninstall-cleanup.ps1" "$LymoraCleanupFile"
!macroend

!macro customUnWelcomePage
  UninstPage custom un.LymoraConfirm un.LymoraConfirmLeave
!macroend

; Defer plugin calls until electron-builder has registered its plugin folders.
!macro customHeader
Function un.LymoraConfirm
  ${If} ${isUpdated}
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Uninstall ${PRODUCT_NAME}" "Choose what to remove from this Windows account."
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateLabel} 0 0 100% 48u "Setup will remove Lymora's installed files, shortcuts and startup entry. Windows may ask for administrator permission to remove this installation's firewall rules."
  Pop $0
  ${NSD_CreateCheckbox} 0 58u 100% 28u "Also delete local chats, stored attachments and settings for this Windows account"
  Pop $LymoraRemoveDataField
  ${NSD_SetState} $LymoraRemoveDataField $LymoraRemoveData
  ${NSD_CreateLabel} 0 96u 100% 48u "Account: $LymoraCleanupAccount. Leave this unchecked to keep your history for reinstalling. Saved files outside Lymora's own folders are kept. Other Windows accounts are not changed."
  Pop $0
  nsDialogs::Show
FunctionEnd

Function un.LymoraConfirmLeave
  ${NSD_GetState} $LymoraRemoveDataField $LymoraRemoveData
  ${If} $LymoraRemoveData == ${BST_CHECKED}
    MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "Permanently delete this account's local Lymora chats, stored attachments and settings? This cannot be undone." IDYES confirmed
    Abort
    confirmed:
  ${EndIf}
FunctionEnd

!macroend

!macro customUnInstall
  ; An update is not an uninstall decision. Never clear user data or startup during it.
  ${IfNot} ${isUpdated}
    ${If} ${FileExists} "$LymoraCleanupFile"
      DetailPrint "Removing Lymora startup, caches and installation-specific firewall rules..."
      nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$LymoraCleanupFile" -InstallDirectory "$INSTDIR" -RemoveUserData $LymoraRemoveData'
      Pop $0
      ${If} $0 != 0
        DetailPrint "Some optional cleanup could not finish. Review uninstall details or Windows Firewall settings."
        ${IfNot} ${Silent}
          MessageBox MB_OK|MB_ICONINFORMATION "Lymora was removed. Some local data, startup, cache or firewall cleanup could not finish. Check Windows startup and Firewall settings. Saved files outside Lymora's own folders were kept."
        ${EndIf}
      ${EndIf}
    ${Else}
      DetailPrint "Cleanup helper missing; application removal still uses the standard uninstaller."
      ${IfNot} ${Silent}
        MessageBox MB_OK|MB_ICONINFORMATION "Lymora was removed, but its cleanup helper was unavailable. Local chats and settings were kept. Check Windows startup and Firewall settings if needed."
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend
