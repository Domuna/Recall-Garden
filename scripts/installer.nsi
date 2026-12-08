Unicode true
RequestExecutionLevel user
SetCompressor zlib
!include "MUI2.nsh"
!include "LogicLib.nsh"

!ifndef INSTALL_NAME
  !define INSTALL_NAME "Recall Garden"
!endif
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${INSTALL_NAME}"
!define STARTUP_KEY "Software\Microsoft\Windows\CurrentVersion\Run"
!define APP_EXE "$INSTDIR\app\Recall Garden.exe"
!define MARKER ".recall-garden-owned"

Name "${INSTALL_NAME} ${VERSION}"
OutFile "${OUTPUT}"
VIProductVersion "${PE_VERSION}.0"
VIAddVersionKey "ProductName" "Recall Garden"
VIAddVersionKey "FileDescription" "Recall Garden Windows Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Recall Garden"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

!macro Init
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${INSTALL_NAME}"
  System::Call 'kernel32::CreateMutexW(p 0, i 0, w "Local\${INSTALL_NAME}-Setup") p .r0 ?e'
  Pop $1
  ${If} $0 == 0
  ${OrIf} $1 == 183
    MessageBox MB_ICONEXCLAMATION|MB_OK "已有 Recall Garden 安装或卸载进程。" /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
!macroend

Function .onInit
  !insertmacro Init
FunctionEnd

Function un.onInit
  !insertmacro Init
FunctionEnd

!macro GuardPath Path
  ${If} ${FileExists} "${Path}\*.*"
  ${AndIfNot} ${FileExists} "${Path}\${MARKER}"
    MessageBox MB_ICONEXCLAMATION|MB_OK "安装目录包含无法识别的文件。请保留资料并检查安装目录。" /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
!macroend

!macro CheckStopped
  ${If} ${FileExists} "${APP_EXE}"
    System::Call 'kernel32::CreateFileW(w "${APP_EXE}", i 0x40000000, i 0, p 0, i 3, i 0x80, p 0) p .r0'
    ${If} $0 == -1
      MessageBox MB_ICONEXCLAMATION|MB_OK "请先从系统托盘退出已安装的 Recall Garden，再重试。" /SD IDOK
      SetErrorLevel 1
      Abort
    ${EndIf}
    System::Call 'kernel32::CloseHandle(p r0)'
  ${EndIf}
!macroend

Section "Recall Garden"
  !insertmacro GuardPath "$INSTDIR\app"
  !insertmacro GuardPath "$INSTDIR\incoming"
  !insertmacro GuardPath "$INSTDIR\previous"
  !insertmacro CheckStopped
  ${If} ${FileExists} "$INSTDIR\previous\${MARKER}"
  ${AndIfNot} ${FileExists} "$INSTDIR\app\${MARKER}"
    ClearErrors
    Rename "$INSTDIR\previous" "$INSTDIR\app"
    IfErrors install_failed
  ${EndIf}
  RMDir /r "$INSTDIR\incoming"
  SetOutPath "$INSTDIR\incoming"
  ClearErrors
  FileOpen $0 "$INSTDIR\incoming\${MARKER}" w
  IfErrors install_failed
  FileClose $0
  File /r "${PAYLOAD}\*.*"
  IfErrors install_failed
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\previous"
  ClearErrors
  ${If} ${FileExists} "$INSTDIR\app\${MARKER}"
    Rename "$INSTDIR\app" "$INSTDIR\previous"
    IfErrors install_failed
  ${EndIf}
  Rename "$INSTDIR\incoming" "$INSTDIR\app"
  IfErrors restore_previous
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  IfErrors restore_previous
  CreateShortCut "$DESKTOP\${INSTALL_NAME}.lnk" "${APP_EXE}"
  CreateShortCut "$SMPROGRAMS\${INSTALL_NAME}.lnk" "${APP_EXE}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "${INSTALL_NAME}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "${APP_EXE}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "Recall Garden"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
  RMDir /r "$INSTDIR\previous"
  Goto done
restore_previous:
  ${If} ${FileExists} "$INSTDIR\app\${MARKER}"
    Rename "$INSTDIR\app" "$INSTDIR\incoming"
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\previous\${MARKER}"
    Rename "$INSTDIR\previous" "$INSTDIR\app"
  ${EndIf}
install_failed:
  SetErrorLevel 1
  MessageBox MB_ICONSTOP|MB_OK "安装未完成。现有个人资料未被更改，请检查磁盘空间或关闭正在运行的版本。" /SD IDOK
  Abort
done:
SectionEnd

Section "Uninstall"
  !insertmacro GuardPath "$INSTDIR\app"
  !insertmacro GuardPath "$INSTDIR\incoming"
  !insertmacro GuardPath "$INSTDIR\previous"
  !insertmacro CheckStopped
  ReadRegStr $0 HKCU "${STARTUP_KEY}" "Recall Garden"
  ${If} $0 == '"${APP_EXE}"'
  ${OrIf} $0 == '${APP_EXE}'
    DeleteRegValue HKCU "${STARTUP_KEY}" "Recall Garden"
  ${EndIf}
  !if "${INSTALL_NAME}" == "Recall Garden"
    ${If} ${FileExists} "${APP_EXE}"
      ExecWait '"${APP_EXE}" --unregister-installed-notifications'
    ${EndIf}
  !endif
  Delete "$DESKTOP\${INSTALL_NAME}.lnk"
  Delete "$SMPROGRAMS\${INSTALL_NAME}.lnk"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\incoming"
  RMDir /r "$INSTDIR\previous"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
