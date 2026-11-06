Var LymoraMenuFolder
Var LymoraDesktop
Var LymoraStartMenu
Var LymoraFolderField
Var LymoraDesktopField
Var LymoraStartMenuField

!macro customInit
  StrCpy $LymoraMenuFolder "${PRODUCT_NAME}"
  StrCpy $LymoraDesktop ${BST_CHECKED}
  StrCpy $LymoraStartMenu ${BST_CHECKED}
  ReadRegStr $0 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" MenuDirectory
  ${If} $0 != ""
    StrCpy $LymoraMenuFolder $0
  ${EndIf}
  ClearErrors
  ReadRegDWORD $0 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" LymoraDesktop
  ${IfNot} ${Errors}
    StrCpy $LymoraDesktop $0
  ${EndIf}
  ClearErrors
  ReadRegDWORD $0 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" LymoraStartMenu
  ${IfNot} ${Errors}
    StrCpy $LymoraStartMenu $0
  ${EndIf}
  Call LymoraValidateFolder
  Pop $0
  ${If} $0 == "0"
    StrCpy $LymoraMenuFolder "${PRODUCT_NAME}"
  ${EndIf}
!macroend

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Welcome to ${PRODUCT_NAME} Setup"
  !define MUI_WELCOMEPAGE_TEXT "Install Lymora for conversations and file sharing on your local network.$\r$\n$\r$\nReview the agreement, choose the installation location and shortcuts, then confirm your choices.$\r$\n$\r$\nNetwork access, notifications and Windows startup are separate choices in the app after installation."
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customPageAfterChangeDir
  Page custom LymoraMenuPage LymoraMenuLeave
  Page custom LymoraTasksPage LymoraTasksLeave
  Page custom LymoraReadyPage
  !define MUI_PAGE_HEADER_TEXT "Installing Lymora"
  !define MUI_PAGE_HEADER_SUBTEXT "Copying application files and preparing your shortcuts. Please wait."
!macroend

; The custom include can precede electron-builder's asynchronous plugin setup.
; Expand page functions only after its complete header has been processed.
!macro customHeader
; Keep the framework's real extraction progress and expose its details pane.
; No simulated percentage, delay, replacement extraction or upgrade logic.
ShowInstDetails show
Function LymoraMenuPage
  ${If} ${isUpdated}
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Start Menu folder" "Choose where the Lymora shortcut will appear."
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateLabel} 0 0 100% 30u "Use one folder name. You can turn the Start Menu shortcut off on the next page."
  Pop $0
  ${NSD_CreateText} 0 38u 100% 14u "$LymoraMenuFolder"
  Pop $LymoraFolderField
  nsDialogs::Show
FunctionEnd

Function LymoraValidateFolder
  StrLen $1 $LymoraMenuFolder
  ${If} $1 == 0
  ${OrIf} $1 > 64
    Push "0"
    Return
  ${EndIf}
  StrCpy $2 0
  ${DoWhile} $2 < $1
    StrCpy $0 $LymoraMenuFolder 1 $2
    ${If} $0 == "\"
    ${OrIf} $0 == "/"
    ${OrIf} $0 == ":"
    ${OrIf} $0 == "."
    ${OrIf} $0 == "*"
    ${OrIf} $0 == "?"
    ${OrIf} $0 == '$\"'
    ${OrIf} $0 == "<"
    ${OrIf} $0 == ">"
    ${OrIf} $0 == "|"
      Push "0"
      Return
    ${EndIf}
    IntOp $2 $2 + 1
  ${Loop}
  StrCpy $0 $LymoraMenuFolder 1 -1
  StrCpy $1 $LymoraMenuFolder 1
  ${If} $0 == " "
  ${OrIf} $1 == " "
    Push "0"
    Return
  ${EndIf}
  ${If} $LymoraMenuFolder == "CON"
  ${OrIf} $LymoraMenuFolder == "PRN"
  ${OrIf} $LymoraMenuFolder == "AUX"
  ${OrIf} $LymoraMenuFolder == "NUL"
    Push "0"
    Return
  ${EndIf}
  StrLen $1 $LymoraMenuFolder
  ${If} $1 == 4
    StrCpy $0 $LymoraMenuFolder 3
    ${If} $0 == "COM"
    ${OrIf} $0 == "LPT"
      StrCpy $0 $LymoraMenuFolder 1 -1
      ${If} $0 >= "1"
      ${AndIf} $0 <= "9"
        Push "0"
        Return
      ${EndIf}
    ${EndIf}
  ${EndIf}
  Push "1"
FunctionEnd

Function LymoraMenuLeave
  ${NSD_GetText} $LymoraFolderField $LymoraMenuFolder
  Call LymoraValidateFolder
  Pop $0
  ${If} $0 != "1"
    MessageBox MB_ICONEXCLAMATION "Use one valid Windows folder name, up to 64 characters, without dots, leading/trailing spaces or filename symbols."
    Abort
  ${EndIf}
FunctionEnd

Function LymoraTasksPage
  ${If} ${isUpdated}
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Additional tasks" "Choose the shortcuts you want."
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateCheckbox} 0 6u 100% 16u "Create a desktop shortcut"
  Pop $LymoraDesktopField
  ${NSD_SetState} $LymoraDesktopField $LymoraDesktop
  ${NSD_CreateCheckbox} 0 34u 100% 16u "Create a Start Menu shortcut"
  Pop $LymoraStartMenuField
  ${NSD_SetState} $LymoraStartMenuField $LymoraStartMenu
  ${NSD_CreateLabel} 0 72u 100% 44u "These choices create shortcuts only. Setup does not enable Windows startup or change firewall permissions."
  Pop $0
  nsDialogs::Show
FunctionEnd

Function LymoraTasksLeave
  ${NSD_GetState} $LymoraDesktopField $LymoraDesktop
  ${NSD_GetState} $LymoraStartMenuField $LymoraStartMenu
FunctionEnd

Function LymoraReadyPage
  ${If} ${isUpdated}
    Abort
  ${EndIf}
  ; Use the framework's directory normalization before displaying the final path.
  Call instFilesPre
  !insertmacro MUI_HEADER_TEXT "Ready to install" "Review your choices, then choose Install."
  nsDialogs::Create 1018
  Pop $0
  StrCpy $1 "No"
  StrCpy $2 "No"
  ${If} $LymoraDesktop == ${BST_CHECKED}
    StrCpy $1 "Yes"
  ${EndIf}
  ${If} $LymoraStartMenu == ${BST_CHECKED}
    StrCpy $2 "$LymoraMenuFolder"
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 110u "Destination:$\r$\n$INSTDIR$\r$\n$\r$\nDesktop shortcut: $1$\r$\nStart Menu folder: $2$\r$\n$\r$\nYour existing local chats and preferences will be kept during an upgrade."
  Pop $0
  GetDlgItem $0 $HWNDPARENT 1
  SendMessage $0 ${WM_SETTEXT} 0 'STR:Install'
  nsDialogs::Show
FunctionEnd

!macroend

!macro customInstall
  SetDetailsPrint both
  DetailPrint "Preparing Lymora shortcuts and uninstall support..."
  SetOutPath "$INSTDIR\resources"
  File "${LYMORA_INSTALLER_SCRIPTS}\uninstall-cleanup.ps1"
  SetOutPath "$INSTDIR"
  ${IfNot} ${isNoDesktopShortcut}
    ${If} $LymoraDesktop == ${BST_CHECKED}
      ${IfNot} ${isUpdated}
      ${OrIf} ${FileExists} "$newDesktopLink"
      CreateShortCut "$newDesktopLink" "$appExe" "" "$appExe" 0
      WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
      ${EndIf}
    ${Else}
      WinShell::UninstShortcut "$newDesktopLink"
      Delete "$newDesktopLink"
    ${EndIf}
  ${EndIf}
    ${If} $LymoraStartMenu == ${BST_CHECKED}
      ${IfNot} ${isUpdated}
      ${OrIf} ${FileExists} "$newStartMenuLink"
      CreateDirectory "$SMPROGRAMS\$LymoraMenuFolder"
      CreateShortCut "$SMPROGRAMS\$LymoraMenuFolder\${SHORTCUT_NAME}.lnk" "$appExe" "" "$appExe" 0
      WinShell::SetLnkAUMI "$SMPROGRAMS\$LymoraMenuFolder\${SHORTCUT_NAME}.lnk" "${APP_ID}"
      ${If} $newStartMenuLink != "$SMPROGRAMS\$LymoraMenuFolder\${SHORTCUT_NAME}.lnk"
        WinShell::UninstShortcut "$newStartMenuLink"
        Delete "$newStartMenuLink"
      ${EndIf}
      ${EndIf}
      StrCpy $newStartMenuLink "$SMPROGRAMS\$LymoraMenuFolder\${SHORTCUT_NAME}.lnk"
      StrCpy $launchLink $newStartMenuLink
      WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" MenuDirectory "$LymoraMenuFolder"
    ${Else}
      WinShell::UninstShortcut "$newStartMenuLink"
      Delete "$newStartMenuLink"
      StrCpy $launchLink $appExe
    ${EndIf}
    WriteRegDWORD SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" LymoraDesktop $LymoraDesktop
    WriteRegDWORD SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" LymoraStartMenu $LymoraStartMenu
    ${IfNot} ${FileExists} "$launchLink"
      StrCpy $launchLink $appExe
    ${EndIf}
    DetailPrint "Lymora installation files and shortcuts are ready."
!macroend
