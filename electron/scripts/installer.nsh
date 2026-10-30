; Extend the installed electron-builder templates; never replace their upgrade/uninstall logic.
!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!include "MUI2.nsh"
!define LYMORA_INSTALLER_SCRIPTS "${PROJECT_DIR}\scripts"

; These must be defined before the framework expands its license page.
!define MUI_LICENSEPAGE_RADIOBUTTONS
!define MUI_LICENSEPAGE_RADIOBUTTONS_TEXT_ACCEPT "I accept the agreement"
!define MUI_LICENSEPAGE_RADIOBUTTONS_TEXT_DECLINE "I do not accept the agreement"

!ifndef BUILD_UNINSTALLER
  !include "${LYMORA_INSTALLER_SCRIPTS}\install-pages.nsh"
!else
  !include "${LYMORA_INSTALLER_SCRIPTS}\uninstall-pages.nsh"
!endif
