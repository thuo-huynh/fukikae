; Torii's installer and uninstaller. Tauri fills in its own values and runs makensis on it.
;
; Copied from `installer.nsi` and `includes\` of tauri-bundler 2.11.1 (tauri-cli 2.13.1), with
; its pages replaced by our own screens (`ui\`, ADR 0018) and what Torii does not use left
; out: all-users installs, other architectures, licence page, start menu folder, file
; associations, deep links, extra binaries. Taken over from Kumo (github.com/thuo-huynh/kumo,
; same author). ADR 0018 says how to compare again when Tauri is updated.

Unicode true
ManifestDPIAware true
ManifestDPIAwareness PerMonitorV2
; Windows' own controls, version 6, which the plugin draws over.
XPStyle on
SetCompressor /SOLID "{{compression}}"
; A text read but written in no language.
!pragma warning error 6000
!pragma warning error 6010
!pragma warning error 6040

{{#if signed_plugins_path}}
!addplugindir "{{signed_plugins_path}}"
{{else}}
{{#each additional_plugins_paths}}
!addplugindir "{{this}}"
{{/each}}
{{/if}}

{{#if deep_link_protocols}}
!error "Deep links are not in this template: take them from Tauri's"
{{/if}}
{{#if file_associations}}
!error "File associations are not in this template: take them from Tauri's"
{{/if}}
{{#if binaries}}
!error "Extra binaries are not in this template: take them from Tauri's"
{{/if}}

!include LogicLib.nsh
!include FileFunc.nsh
!include WinMessages.nsh
!include x64.nsh
!include "Win\COM.nsh"
!include "Win\Propkey.nsh"
!include "Win\RestartManager.nsh"

!define TAURIDIR "{{tauri_dir}}"
!define MANUFACTURER "{{manufacturer}}"
!define PRODUCTNAME "{{product_name}}"
!define VERSION "{{version}}"
!define VERSIONWITHBUILD "{{version_with_build}}"
!define HOMEPAGE "{{homepage}}"
!define INSTALLMODE "{{install_mode}}"
!define MAINBINARYNAME "{{main_binary_name}}"
!define MAINBINARYSRCPATH "{{main_binary_path}}"
!define BUNDLEID "{{bundle_id}}"
!define COPYRIGHT "{{copyright}}"
!define OUTFILE "{{out_file}}"
!define ARCH "{{arch}}"
!define WEBVIEW2INSTALLERARGS "{{webview2_installer_args}}"
; The app's name up to 0.8 (ADR 0019).
!define OLDNAME "Fukikae"
; Still under the old name, which nobody sees: so this one updates that one, in the same folder.
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${OLDNAME}"
!define MANUKEY "Software\${MANUFACTURER}"
!define MANUPRODUCTKEY "${MANUKEY}\${PRODUCTNAME}"
!define UNINSTALLERSIGNCOMMAND "{{uninstaller_sign_cmd}}"
!define ESTIMATEDSIZE "{{estimated_size}}"

!if "${INSTALLMODE}" != "currentUser"
  !error "This template installs for the current user only"
!endif
!if "${ARCH}" != "x64"
  !error "This template is for x64 only"
!endif

; Built by scripts/prepare-release.sh.
!ifndef SETUPUI
  !define SETUPUI "${TAURIDIR}\installer\ui\target\i686-pc-windows-msvc\release"
!endif
!addplugindir "${SETUPUI}"

; Where the app keeps its things, wherever it is installed: the Library, settings and Models. What
; can be made again (WebView2, copies of videos) is in the folder of the same name in $LOCALAPPDATA.
!define DATA "$APPDATA\${BUNDLEID}"

Name "${PRODUCTNAME}"
Caption "$(setupCaption)"
UninstallCaption "$(uninstallCaption)"
; Not ": Completed" after it, which NSIS adds in front of an error too.
SubCaption 3 " "
SubCaption 4 " "
UninstallSubCaption 1 " "
UninstallSubCaption 2 " "
BrandingText " "
OutFile "${OUTFILE}"
Icon "${TAURIDIR}\icons\icon.ico"
UninstallIcon "${TAURIDIR}\icons\icon.ico"
RequestExecutionLevel user
ShowInstDetails nevershow
ShowUninstDetails nevershow
AutoCloseWindow true

; Not used as such: it differs from $INSTDIR once `/D=` gave another.
!define PLACEHOLDER_INSTALL_DIR "placeholder\${PRODUCTNAME}"
InstallDir "${PLACEHOLDER_INSTALL_DIR}"

VIProductVersion "${VERSIONWITHBUILD}"
VIAddVersionKey "ProductName" "${PRODUCTNAME}"
VIAddVersionKey "FileDescription" "${PRODUCTNAME}"
VIAddVersionKey "LegalCopyright" "${COPYRIGHT}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"

!if "${UNINSTALLERSIGNCOMMAND}" != ""
  !uninstfinalize '${UNINSTALLERSIGNCOMMAND}'
!endif

Var InstallerArgs
Var PassiveMode      ; /P: no questions, only the progress
Var UpdateMode       ; /UPDATE: run by the app to update itself
Var NoShortcutMode   ; /NS
Var DeleteData       ; the box ticked in the uninstaller, or /DELETEAPPDATA
Var LaunchArgs       ; /ARGS, handed to the app by /R
Var ExistingVersion  ; empty when Torii is not installed yet
Var Compared         ; 1 when this one is newer than that, 0 when the same, -1 when older
Var Answer
Var Running          ; "" when Torii is closed, "yes", or "denied" when we may not close it
Var Session
Var ShortcutMatches
Var MsiCode          ; of the one installed by the .msi, which is another program to Windows
Var MsiFolder

; ---- Texts ----
; English comes first: it is what Windows in any other language gets.

LoadLanguageFile "${NSISDIR}\Contrib\Language files\English.nlf"
LoadLanguageFile "${NSISDIR}\Contrib\Language files\Vietnamese.nlf"

; Takes both languages at once, so that neither can be forgotten.
!macro Text name english vietnamese
  LangString ${name} ${LANG_ENGLISH} "${english}"
  LangString ${name} ${LANG_VIETNAMESE} "${vietnamese}"
!macroend
!define Text "!insertmacro Text"

${Text} setupCaption "Torii Setup" "Cài đặt Torii"
${Text} uninstallCaption "Uninstall Torii" "Gỡ cài đặt Torii"
${Text} minimise "Minimize" "Thu nhỏ"
${Text} close "Close" "Đóng"
${Text} cancel "Cancel" "Huỷ"
${Text} back "Back" "Quay lại"
${Text} retry "Try again" "Thử lại"

${Text} startTitle "Install Torii" "Cài Torii"
${Text} startText "Version ${VERSION}. It installs for your Windows account only." "Phiên bản ${VERSION}. Torii chỉ cài cho tài khoản Windows này."
${Text} updateTitle "Update Torii" "Cập nhật Torii"
${Text} updateText "From version $ExistingVersion to ${VERSION}. Your library, saved words and settings stay as they are." "Từ phiên bản $ExistingVersion lên ${VERSION}. Thư viện, từ đã lưu và cài đặt của bạn được giữ nguyên."
${Text} folder "Folder" "Thư mục"
${Text} change "Change" "Đổi"
${Text} chooseFolder "Choose where to install Torii" "Chọn nơi cài Torii"
${Text} install "Install" "Cài"
${Text} update "Update" "Cập nhật"

${Text} sameTitle "Already installed" "Torii đã được cài"
${Text} sameText "This computer already has version ${VERSION}. Installing it again keeps your library, saved words and settings." "Máy này đã có phiên bản ${VERSION}. Cài lại vẫn giữ nguyên thư viện, từ đã lưu và cài đặt của bạn."
${Text} again "Install again" "Cài lại"
${Text} remove "Uninstall" "Gỡ cài đặt"
${Text} olderTitle "This version is older" "Bản này cũ hơn"
${Text} olderText "This computer has version $ExistingVersion, and this installer has ${VERSION}. An older version may not be able to read what the newer one saved." "Máy này đang có phiên bản $ExistingVersion, còn bộ cài này là ${VERSION}. Bản cũ có thể không đọc được dữ liệu bản mới đã lưu."
${Text} installAnyway "Install anyway" "Vẫn cài"

${Text} runningTitle "Torii is open" "Torii đang mở"
${Text} runningText "Torii has to close before this can go on. Downloads go on the next time you open it." "Cần đóng Torii để tiếp tục. Phần đang tải dở sẽ tải tiếp ở lần mở sau."
${Text} closeApp "Close Torii and go on" "Đóng Torii và tiếp tục"
${Text} deniedText "Torii runs as administrator, so it cannot be closed from here. Close it yourself, then try again." "Torii đang chạy bằng quyền quản trị nên không đóng được từ đây. Bạn hãy tự đóng Torii rồi thử lại."

${Text} installingTitle "Installing Torii" "Đang cài Torii"
${Text} installingText "Copying files" "Đang chép tệp vào máy"
${Text} webviewDownload "Downloading WebView2 from Microsoft, which Torii needs" "Đang tải WebView2 của Microsoft, thành phần Torii cần để chạy"
${Text} webviewInstall "Installing WebView2" "Đang cài WebView2"

${Text} doneTitle "Torii is ready" "Đã cài xong Torii"
${Text} doneText "Version ${VERSION} is installed." "Phiên bản ${VERSION} đã sẵn sàng."
${Text} openApp "Open Torii now" "Mở Torii ngay"
${Text} desktopShortcut "Put a shortcut on the desktop" "Tạo lối tắt trên màn hình nền"
${Text} finish "Finish" "Xong"

${Text} failedTitle "Torii was not installed" "Chưa cài được Torii"
${Text} failedText "Something went wrong." "Có lỗi xảy ra."
${Text} failedClose "Torii is open and could not be closed. Close it, then try again." "Torii đang mở và không đóng được. Bạn hãy đóng Torii rồi thử lại."
${Text} failedFiles "Could not write to $INSTDIR. Another program may be using these files, the disk may be full, or the folder may not allow it." "Không ghi được vào $INSTDIR. Có thể chương trình khác đang dùng các tệp này, ổ đĩa đã đầy hoặc thư mục không cho phép ghi."
${Text} failedDownload "WebView2 could not be downloaded, and Torii cannot run without it. Check your internet connection, then try again." "Không tải được WebView2, mà Torii không chạy được nếu thiếu nó. Bạn hãy kiểm tra kết nối mạng rồi thử lại."
${Text} failedWebview "WebView2 could not be installed (error $0), and Torii cannot run without it." "Không cài được WebView2 (lỗi $0), mà Torii không chạy được nếu thiếu nó."

${Text} removingMsi "Removing the version installed from the .msi file" "Đang gỡ bản cài bằng file .msi"
${Text} failedMsi "The version installed from the .msi file could not be removed (error $0). Uninstall Torii in Windows Settings, then try again." "Không gỡ được bản cài bằng file .msi (lỗi $0). Bạn hãy gỡ Torii trong Cài đặt của Windows rồi thử lại."

${Text} removeTitle "Uninstall Torii?" "Gỡ cài đặt Torii?"
${Text} removeText "Your own videos, subtitles and PDFs are never touched." "Video, phụ đề và PDF của riêng bạn không bao giờ bị đụng tới."
${Text} deleteData "Delete Torii's data too" "Xoá cả dữ liệu của Torii"
${Text} deleteDataAbout "Your library, saved words, reviews, recordings, settings and the downloaded models will be lost and cannot be brought back." "Thư viện, từ đã lưu, lịch sử ôn tập, bản ghi âm, cài đặt và các mô hình đã tải sẽ mất và không lấy lại được."
${Text} removingTitle "Uninstalling Torii" "Đang gỡ cài đặt Torii"
${Text} removingText "Deleting files" "Đang xoá tệp"
${Text} removedTitle "Torii is uninstalled" "Đã gỡ cài đặt Torii"
${Text} removedKept "Your library, saved words and settings are still on this computer, for when you install Torii again." "Thư viện, từ đã lưu và cài đặt vẫn còn trên máy, để dùng khi bạn cài lại Torii."
${Text} removedAll "Torii's data was deleted." "Dữ liệu của Torii đã được xoá."
${Text} removedPartly "Some of Torii's data could not be deleted. It is in ${DATA} or $LOCALAPPDATA\${BUNDLEID}." "Một phần dữ liệu của Torii chưa xoá được. Phần đó nằm ở ${DATA} hoặc $LOCALAPPDATA\${BUNDLEID}."
${Text} removeFailedTitle "Torii was not uninstalled" "Chưa gỡ được Torii"

; ---- Torii's screens, see installer\ui\src\plugin.rs ----

Page custom PageStart
Page instfiles "" PageInstalling
Page custom PageDone
UninstPage custom un.PageStart
UninstPage instfiles "" un.PageRemoving
UninstPage custom un.PageDone

; Tells the Restart Manager which programs to look for. `$MsiFolder` is empty in the uninstaller.
!macro RegisterApp
  !insertmacro RestartManager_RegisterFile $Session "$INSTDIR\${MAINBINARYNAME}.exe"
  ${If} $MsiFolder != ""
    !insertmacro RestartManager_RegisterFile $Session "$MsiFolder\${MAINBINARYNAME}.exe"
  ${EndIf}
!macroend

; What the installer and the uninstaller both do; the functions of the latter begin with `un.`.
!macro Shared un start
  Function ${start}
    fukikae_setup::start "${DATA}\installer-theme.ini" "$(minimise)" "$(close)"
  FunctionEnd

  ; Sets $Running, through Windows' Restart Manager.
  Function ${un}LookForApp
    StrCpy $Running ""
    !insertmacro RestartManager_StartSession $Session
    ${If} $Session != ""
      !insertmacro RegisterApp
      ${If} $0 = 0
        System::Call 'RSTRTMGR::RmGetList(i $Session, *i .r1, *i 0 .r2, p 0, *i .r3) i .r0'
        ${If} $0 = 234 ; ERROR_MORE_DATA: there are some
          StrCpy $Running "yes"
          IntOp $0 $3 & ${RmRebootReasonPermissionDenied}
          ${If} $0 <> 0
            StrCpy $Running "denied"
          ${EndIf}
        ${EndIf}
      ${EndIf}
      !insertmacro RestartManager_EndSession $Session
    ${EndIf}
  FunctionEnd

  ; Asks until Torii may be closed. $Answer is `go`, `back` or `close`.
  Function ${un}AskAboutApp
    ask:
    Call ${un}LookForApp
    StrCpy $Answer "go"
    ${If} $Running == "yes"
      fukikae_setup::screen "$(runningTitle)" "$(runningText)"
      fukikae_setup::button "go" "$(closeApp)"
      fukikae_setup::button "back" "$(back)"
      fukikae_setup::ask
      Pop $Answer
    ${ElseIf} $Running == "denied"
      fukikae_setup::screen "$(runningTitle)" "$(deniedText)"
      fukikae_setup::button "go" "$(retry)"
      fukikae_setup::button "back" "$(back)"
      fukikae_setup::ask
      Pop $Answer
      ${If} $Answer == "go"
        Goto ask
      ${EndIf}
    ${EndIf}
  FunctionEnd

  ; Closes Torii, from a section: whoever is there to ask has been asked by then.
  Function ${un}CloseApp
    Call ${un}LookForApp
    ${If} $Running == ""
      Return
    ${EndIf}
    StrCpy $0 1
    ${If} $Running == "yes"
      !insertmacro RestartManager_StartSession $Session
      !insertmacro RegisterApp
      System::Call 'RSTRTMGR::RmShutdown(i $Session, i ${RmForceShutdown}, p 0) i .r0'
      !insertmacro RestartManager_EndSession $Session
    ${EndIf}
    ${If} $0 <> 0
      Push "$(failedClose)"
      Call ${un}Fail
    ${EndIf}
  FunctionEnd

  ; Gives up with the text on the stack: on the screen, or in the console without one.
  Function ${un}Fail
    Pop $1
    ${If} ${Silent}
      System::Call 'kernel32::AttachConsole(i -1) i .r0'
      ${If} $0 <> 0
        System::Call 'kernel32::GetStdHandle(i -11) p .r0'
        FileWrite $0 "$1$\r$\n"
      ${EndIf}
    ${Else}
      fukikae_setup::fail "$1"
    ${EndIf}
    SetErrorLevel 2
    Abort
  FunctionEnd
!macroend
!insertmacro Shared "" ".onGUIInit"
!insertmacro Shared "un." "un.onGUIInit"

; ---- Installing ----

; Sets $MsiCode and $MsiFolder when Torii came from the .msi, and $ExistingVersion with them.
Function LookForMsi
  StrCpy $R0 0
  ${Do}
    EnumRegKey $R1 HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall" $R0
    ${If} $R1 == ""
      Return
    ${EndIf}
    IntOp $R0 $R0 + 1
    StrCpy $R2 "Software\Microsoft\Windows\CurrentVersion\Uninstall\$R1"
    ReadRegStr $R3 HKLM "$R2" "DisplayName"
    ReadRegStr $R4 HKLM "$R2" "Publisher"
    ReadRegDWORD $R5 HKLM "$R2" "WindowsInstaller"
    StrCpy $R4 "$R4\$R3"
    ${If} $R4 != "${MANUFACTURER}\${PRODUCTNAME}"
    ${AndIf} $R4 != "fukikae\${OLDNAME}"
      StrCpy $R5 0
    ${EndIf}
    ${If} $R5 = 1
      StrCpy $MsiCode $R1
      ReadRegStr $ExistingVersion HKLM "$R2" "DisplayVersion"
      ReadRegStr $MsiFolder HKLM "$R2" "InstallLocation"
      ${If} $MsiFolder == ""
        StrCpy $MsiFolder "$PROGRAMFILES64\$R3"
      ${EndIf}
      StrCpy $R3 $MsiFolder 1 -1
      ${If} $R3 == "\"
        StrCpy $MsiFolder $MsiFolder -1
      ${EndIf}
      Return
    ${EndIf}
  ${Loop}
FunctionEnd

; `/LANG=1066` shows Vietnamese on any Windows, `/LANG=1033` English: to look at both.
!macro ChooseLanguage
  ${GetOptions} $InstallerArgs "/LANG=" $0
  ${IfNot} ${Errors}
    StrCpy $LANGUAGE $0
  ${EndIf}
!macroend

Function .onInit
  ${GetParameters} $InstallerArgs
  !insertmacro ChooseLanguage
  ${GetOptions} $InstallerArgs "/P" $PassiveMode
  ${IfNot} ${Errors}
    StrCpy $PassiveMode 1
  ${EndIf}
  ${GetOptions} $InstallerArgs "/NS" $NoShortcutMode
  ${IfNot} ${Errors}
    StrCpy $NoShortcutMode 1
  ${EndIf}
  ${GetOptions} $InstallerArgs "/UPDATE" $UpdateMode
  ${IfNot} ${Errors}
    StrCpy $UpdateMode 1
  ${EndIf}

  SetShellVarContext current
  SetRegView 64

  ; Into the folder of the one that is there, unless `/D=` says where.
  ReadRegStr $ExistingVersion HKCU "${UNINSTKEY}" "DisplayVersion"
  ReadRegStr $0 HKCU "${UNINSTKEY}" "UninstallString"
  StrCpy $0 $0 -1 1 ; without its quotes
  ${GetParent} $0 $0
  ${If} $INSTDIR == "${PLACEHOLDER_INSTALL_DIR}"
    ${If} $0 != ""
      StrCpy $INSTDIR $0
    ${Else}
      StrCpy $INSTDIR "$LOCALAPPDATA\${PRODUCTNAME}"
    ${EndIf}
  ${EndIf}
  Call LookForMsi
  nsis_tauri_utils::SemverCompare "${VERSION}" "$ExistingVersion"
  Pop $Compared
FunctionEnd

Function PageStart
  ${If} $PassiveMode = 1
    Abort
  ${EndIf}

  start:
  ${If} $ExistingVersion == ""
    fukikae_setup::screen "$(startTitle)" "$(startText)"
    fukikae_setup::folder "$INSTDIR" "$(folder)" "$(change)"
    fukikae_setup::button "install" "$(install)"
  ${ElseIf} $Compared = 0
    fukikae_setup::screen "$(sameTitle)" "$(sameText)"
    fukikae_setup::button "install" "$(again)"
    ; Ours is not there to uninstall when it came from the .msi.
    ${If} $MsiCode == ""
      fukikae_setup::button "remove" "$(remove)"
    ${EndIf}
  ${ElseIf} $Compared = -1
    fukikae_setup::screen "$(olderTitle)" "$(olderText)"
    fukikae_setup::button "install" "$(installAnyway)"
    fukikae_setup::button "close" "$(cancel)"
  ${Else}
    fukikae_setup::screen "$(updateTitle)" "$(updateText)"
    fukikae_setup::button "install" "$(update)"
  ${EndIf}
  fukikae_setup::ask
  Pop $Answer

  ${If} $Answer == "folder"
    nsDialogs::SelectFolderDialog "$(chooseFolder)" "$INSTDIR"
    Pop $0
    ${If} $0 != "error"
      ; In a folder of its own, not among the files of another program.
      ${GetFileName} "$0" $1
      ${If} $1 != "${PRODUCTNAME}"
        StrCpy $1 $0 1 -1
        ${If} $1 == "\" ; the root of a drive
          StrCpy $0 $0 -1
        ${EndIf}
        StrCpy $0 "$0\${PRODUCTNAME}"
      ${EndIf}
      StrCpy $INSTDIR $0
    ${EndIf}
    Goto start
  ${ElseIf} $Answer == "remove"
    ReadRegStr $0 HKCU "${UNINSTKEY}" "UninstallString"
    ClearErrors
    Exec '$0'
    ${If} ${Errors}
      Goto start
    ${EndIf}
    Quit
  ${ElseIf} $Answer == "install"
    Call AskAboutApp
    ${If} $Answer == "back"
      Goto start
    ${ElseIf} $Answer == "go"
      Return
    ${EndIf}
  ${EndIf}
  SetErrorLevel 1
  Quit
FunctionEnd

Function PageInstalling
  fukikae_setup::progress "$(installingTitle)" "$(installingText)" "$(failedTitle)" "$(failedText)" "$(retry)" "$(close)"
FunctionEnd

Function PageDone
  ${If} $PassiveMode = 1
    Abort
  ${EndIf}
  fukikae_setup::screen "$(doneTitle)" "$(doneText)"
  fukikae_setup::check "open" "$(openApp)" "" "1"
  ; Someone who updates and has none may have deleted it on purpose.
  StrCpy $0 1
  ${If} $ExistingVersion != ""
  ${AndIfNot} ${FileExists} "$DESKTOP\${PRODUCTNAME}.lnk"
    StrCpy $0 0
  ${EndIf}
  fukikae_setup::check "desktop" "$(desktopShortcut)" "" "$0"
  fukikae_setup::button "finish" "$(finish)"
  fukikae_setup::ask
  Pop $Answer
  ${If} $Answer != "finish"
    Return
  ${EndIf}
  fukikae_setup::ticked "desktop"
  Pop $0
  ${If} $0 = 1
    Call DesktopShortcut
  ${EndIf}
  fukikae_setup::ticked "open"
  Pop $0
  ${If} $0 = 1
    nsis_tauri_utils::RunAsUser "$INSTDIR\${MAINBINARYNAME}.exe" ""
  ${EndIf}
FunctionEnd

; Groups the windows of the app with its shortcut on the taskbar, and names its notifications.
!macro SetLnkAppUserModelId shortcut
  !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
  ${If} $0 P<> 0
    ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
    ${If} $1 P<> 0
      Push "${shortcut}"
      ${IPersistFile::Load} $1 '(s, ${STGM_READWRITE})'
      ${IUnknown::QueryInterface} $0 '("${IID_IPropertyStore}",.r2)'
      ${If} $2 P<> 0
        System::Call 'Oleaut32::SysAllocString(w "${BUNDLEID}") p.r3'
        System::Call '*${SYSSTRUCT_PROPERTYKEY}(${PKEY_AppUserModel_ID})p.r4'
        System::Call '*${SYSSTRUCT_PROPVARIANT}(${VT_BSTR},,&i${NSIS_PTR_SIZE} $3)p.r5'
        ${IPropertyStore::SetValue} $2 '($4,$5)'

        System::Call 'Oleaut32::SysFreeString(p r3)'
        System::Free $4
        System::Free $5
        ${IPropertyStore::Commit} $2 ""
        ${IUnknown::Release} $2 ""
        Push "${shortcut}"
        ${IPersistFile::Save} $1 '(s,1)'
      ${EndIf}
      ${IUnknown::Release} $1 ""
    ${EndIf}
    ${IUnknown::Release} $0 ""
  ${EndIf}
!macroend

; Pushes 1 when the shortcut opens `target`: another one of that name is not ours.
!macro IsShortcutTarget shortcut target
  StrCpy $3 0
  !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
  ${If} $0 P<> 0
    ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}", .r1)'
    ${If} $1 P<> 0
      Push "${shortcut}"
      ${IPersistFile::Load} $1 '(s, ${STGM_READ})'
      System::Alloc 520 ; MAX_PATH characters
      Pop $2
      ${IShellLink::GetPath} $0 '(.r2, 260, 0, 0x4)' ; SLGP_RAWPATH
      ${If} $2 == "${target}"
        StrCpy $3 1
      ${EndIf}
      System::Free $2
      ${IUnknown::Release} $1 ""
    ${EndIf}
    ${IUnknown::Release} $0 ""
  ${EndIf}
  Push $3
!macroend

; Gives the shortcut of the old name the present one. One that was deleted stays away.
!macro RenameShortcut folder
  ${If} ${FileExists} "${folder}\${OLDNAME}.lnk"
    !insertmacro IsShortcutTarget "${folder}\${OLDNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $ShortcutMatches
    ${If} $ShortcutMatches = 1
      Delete "${folder}\${PRODUCTNAME}.lnk"
      Rename "${folder}\${OLDNAME}.lnk" "${folder}\${PRODUCTNAME}.lnk"
    ${EndIf}
  ${EndIf}
!macroend

Function StartMenuShortcut
  ${If} $UpdateMode = 1
  ${OrIf} $NoShortcutMode = 1
    Return
  ${EndIf}
  CreateShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
  !insertmacro SetLnkAppUserModelId "$SMPROGRAMS\${PRODUCTNAME}.lnk"
FunctionEnd

Function DesktopShortcut
  ${If} $UpdateMode = 1
  ${OrIf} $NoShortcutMode = 1
    Return
  ${EndIf}
  CreateShortcut "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
  !insertmacro SetLnkAppUserModelId "$DESKTOP\${PRODUCTNAME}.lnk"
FunctionEnd

!define WEBVIEW2 "Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

Section WebView2
  ; Torii cannot have been running without it.
  ${If} $UpdateMode = 1
    Return
  ${EndIf}
  ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\${WEBVIEW2}" "pv"
  ${If} $0 == ""
    ReadRegStr $0 HKCU "SOFTWARE\${WEBVIEW2}" "pv"
  ${EndIf}
  ${If} $0 != ""
    Return
  ${EndIf}

  ${IfNot} ${Silent}
    fukikae_setup::say "$(webviewDownload)"
  ${EndIf}
  Delete "$TEMP\MicrosoftEdgeWebview2Setup.exe"
  NSISdl::download "https://go.microsoft.com/fwlink/p/?LinkId=2124703" "$TEMP\MicrosoftEdgeWebview2Setup.exe"
  Pop $0
  ${If} $0 != "success"
    Push "$(failedDownload)"
    Call Fail
  ${EndIf}
  ${IfNot} ${Silent}
    fukikae_setup::say "$(webviewInstall)"
  ${EndIf}
  ClearErrors
  ExecWait '"$TEMP\MicrosoftEdgeWebview2Setup.exe" ${WEBVIEW2INSTALLERARGS} /install' $0
  ${If} ${Errors}
    StrCpy $0 "?"
  ${EndIf}
  ${If} $0 != 0
    Push "$(failedWebview)"
    Call Fail
  ${EndIf}
  ${IfNot} ${Silent}
    fukikae_setup::say "$(installingText)"
  ${EndIf}
SectionEnd

Section Install
  Call CloseApp

  ; Two of them would share one Library. Windows asks for an administrator, so not without a
  ; person there.
  ${If} $MsiCode != ""
  ${AndIfNot} ${Silent}
    fukikae_setup::say "$(removingMsi)"
    ClearErrors
    ExecWait '"$SYSDIR\msiexec.exe" /x $MsiCode /qb /norestart' $0
    ${If} ${Errors}
      StrCpy $0 "?"
    ${EndIf}
    ${If} $0 != 0
    ${AndIf} $0 != 3010 ; done, once Windows restarts
    ${AndIf} $0 != 1605 ; gone already
      Push "$(failedMsi)"
      Call Fail
    ${EndIf}
    fukikae_setup::say "$(installingText)"
  ${EndIf}

  ; A file that cannot be written is told on Torii's own screen, not in a box of NSIS's.
  SetOverwrite try
  StrCpy $R0 0
  again:
  ClearErrors
  SetOutPath $INSTDIR
  File "${MAINBINARYSRCPATH}"
  {{#each resources_dirs}}
  CreateDirectory "$INSTDIR\\{{this}}"
  {{/each}}
  {{#each resources}}
  File /a "/oname={{this.[1]}}" "{{no-escape @key}}"
  {{/each}}
  WriteUninstaller "$INSTDIR\uninstall.exe"
  ${If} ${Errors}
    ; A virus scanner may hold a file for a moment.
    IntOp $R0 $R0 + 1
    ${If} $R0 < 5
      Sleep 1000
      Goto again
    ${EndIf}
    Push "$(failedFiles)"
    Call Fail
  ${EndIf}

  ; Up to 0.6 these came with the installer. The app downloads them now (ADR 0015), so an upgrade
  ; must not leave 400 MB of old copies behind.
  Delete "$INSTDIR\ffmpeg.exe"
  Delete "$INSTDIR\ffprobe.exe"
  Delete "$INSTDIR\yt-dlp.exe"
  Delete "$INSTDIR\pdfium.dll"
  Delete "$INSTDIR\dict.sqlite"
  ; Up to 0.7, for a translation model that is gone (ADR 0014).
  Delete "$INSTDIR\onnxruntime.dll"

  WriteRegStr HKCU "${MANUPRODUCTKEY}" "" $INSTDIR

  ; What Windows shows in its list of apps.
  WriteRegStr HKCU "${UNINSTKEY}" "MainBinaryName" "${MAINBINARYNAME}.exe"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "${PRODUCTNAME}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\""
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "${MANUFACTURER}"
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$\"$INSTDIR$\""
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" "$\"$INSTDIR\uninstall.exe$\""
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" "1"
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" "1"
  ; Without the Models, which the app downloads.
  IntFmt $0 "0x%08X" ${ESTIMATEDSIZE}
  WriteRegDWORD HKCU "${UNINSTKEY}" "EstimatedSize" "$0"
  !if "${HOMEPAGE}" != ""
    WriteRegStr HKCU "${UNINSTKEY}" "URLInfoAbout" "${HOMEPAGE}"
    WriteRegStr HKCU "${UNINSTKEY}" "URLUpdateInfo" "${HOMEPAGE}"
    WriteRegStr HKCU "${UNINSTKEY}" "HelpLink" "${HOMEPAGE}"
  !endif

  DeleteRegKey HKCU "Software\fukikae\${OLDNAME}"
  DeleteRegKey /ifempty HKCU "Software\fukikae"
  !insertmacro RenameShortcut "$SMPROGRAMS"
  !insertmacro RenameShortcut "$DESKTOP"
  Call StartMenuShortcut
  ; The last screen, which asks, is not shown then. Someone who has Torii without the shortcut may
  ; have deleted it on purpose.
  ${If} $ExistingVersion == ""
    ${If} $PassiveMode = 1
    ${OrIf} ${Silent}
      Call DesktopShortcut
    ${EndIf}
  ${EndIf}
SectionEnd

Function .onInstSuccess
  ; The last screen starts the app otherwise.
  ${If} $PassiveMode = 1
  ${OrIf} ${Silent}
    ${GetOptions} $InstallerArgs "/R" $LaunchArgs
    ${IfNot} ${Errors}
      ${GetOptions} $InstallerArgs "/ARGS" $LaunchArgs
      nsis_tauri_utils::RunAsUser "$INSTDIR\${MAINBINARYNAME}.exe" "$LaunchArgs"
    ${EndIf}
  ${EndIf}
FunctionEnd

; ---- Uninstalling ----

Function un.onInit
  SetShellVarContext current
  SetRegView 64
  ${GetParameters} $InstallerArgs
  !insertmacro ChooseLanguage
  ${GetOptions} $InstallerArgs "/P" $PassiveMode
  ${IfNot} ${Errors}
    StrCpy $PassiveMode 1
  ${EndIf}
  ${GetOptions} $InstallerArgs "/UPDATE" $UpdateMode
  ${IfNot} ${Errors}
    StrCpy $UpdateMode 1
  ${EndIf}
  ${GetOptions} $InstallerArgs "/DELETEAPPDATA" $DeleteData
  ${IfNot} ${Errors}
    StrCpy $DeleteData 1
  ${EndIf}
FunctionEnd

Function un.PageStart
  ${If} $PassiveMode = 1
    Abort
  ${EndIf}

  start:
  fukikae_setup::screen "$(removeTitle)" "$(removeText)"
  fukikae_setup::check "data" "$(deleteData)" "$(deleteDataAbout)" "$DeleteData"
  fukikae_setup::button "remove" "$(remove)"
  fukikae_setup::button "close" "$(cancel)"
  fukikae_setup::ask
  Pop $Answer
  ${If} $Answer == "remove"
    fukikae_setup::ticked "data"
    Pop $DeleteData
    Call un.AskAboutApp
    ${If} $Answer == "back"
      Goto start
    ${ElseIf} $Answer == "go"
      Return
    ${EndIf}
  ${EndIf}
  SetErrorLevel 1
  Quit
FunctionEnd

Function un.PageRemoving
  fukikae_setup::progress "$(removingTitle)" "$(removingText)" "$(removeFailedTitle)" "$(failedText)" "$(retry)" "$(close)"
FunctionEnd

Function un.PageDone
  ${If} $PassiveMode = 1
    Abort
  ${EndIf}
  ${If} $DeleteData <> 1
    fukikae_setup::screen "$(removedTitle)" "$(removedKept)"
  ${ElseIf} ${FileExists} "${DATA}\*.*"
  ${OrIf} ${FileExists} "$LOCALAPPDATA\${BUNDLEID}\*.*"
    fukikae_setup::screen "$(removedTitle)" "$(removedPartly)"
  ${Else}
    fukikae_setup::screen "$(removedTitle)" "$(removedAll)"
  ${EndIf}
  fukikae_setup::button "close" "$(close)"
  fukikae_setup::ask
  Pop $Answer
FunctionEnd

!macro UnpinShortcut shortcut
  !insertmacro ComHlpr_CreateInProcInstance ${CLSID_StartMenuPin} ${IID_IStartMenuPinnedList} r0 ""
  ${If} $0 P<> 0
    System::Call 'SHELL32::SHCreateItemFromParsingName(ws, p0, g "${IID_IShellItem}", *p0r1)' "${shortcut}"
    ${If} $1 P<> 0
      ${IStartMenuPinnedList::RemoveFromList} $0 '(r1)'
      ${IUnknown::Release} $1 ""
    ${EndIf}
    ${IUnknown::Release} $0 ""
  ${EndIf}
!macroend

!macro RemoveShortcut shortcut
  !insertmacro IsShortcutTarget "${shortcut}" "$INSTDIR\${MAINBINARYNAME}.exe"
  Pop $ShortcutMatches
  ${If} $ShortcutMatches = 1
    !insertmacro UnpinShortcut "${shortcut}"
    Delete "${shortcut}"
  ${EndIf}
!macroend

; Its recent items on the taskbar.
!macro DeleteAppUserModelId
  !insertmacro ComHlpr_CreateInProcInstance ${CLSID_DestinationList} ${IID_ICustomDestinationList} r1 ""
  ${If} $1 P<> 0
    ${ICustomDestinationList::DeleteList} $1 '("${BUNDLEID}")'
    ${IUnknown::Release} $1 ""
  ${EndIf}
  !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ApplicationDestinations} ${IID_IApplicationDestinations} r1 ""
  ${If} $1 P<> 0
    ${IApplicationDestinations::SetAppID} $1 '("${BUNDLEID}")i.r0'
    ${If} $0 >= 0
      ${IApplicationDestinations::RemoveAllDestinations} $1 ''
    ${EndIf}
    ${IUnknown::Release} $1 ""
  ${EndIf}
!macroend

; Both folders are the app's alone: what the learner brings in stays where it was.
Function un.DeleteData
  RMDir /r "${DATA}"
  RMDir /r "$LOCALAPPDATA\${BUNDLEID}"
FunctionEnd

Section Uninstall
  ; AutoCloseWindow is for the installer alone. Without this the last screen never comes.
  SetAutoClose true
  Call un.CloseApp

  SetOutPath $TEMP
  Delete "$INSTDIR\${MAINBINARYNAME}.exe"
  ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    Push "$(failedClose)"
    Call un.Fail
  ${EndIf}
  {{#each resources}}
  Delete "$INSTDIR\\{{this.[1]}}"
  {{/each}}
  Delete "$INSTDIR\uninstall.exe"
  {{#each resources_ancestors}}
  RMDir "$INSTDIR\\{{this}}"
  {{/each}}

  ${If} $UpdateMode <> 1
    !insertmacro DeleteAppUserModelId
    !insertmacro RemoveShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk"
    !insertmacro RemoveShortcut "$DESKTOP\${PRODUCTNAME}.lnk"
    ; Starting with Windows, when the app was set to.
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${OLDNAME}"
  ${EndIf}
  DeleteRegKey HKCU "${UNINSTKEY}"

  ${If} $DeleteData = 1
  ${AndIf} $UpdateMode <> 1
    DeleteRegKey HKCU "${MANUPRODUCTKEY}"
    DeleteRegKey /ifempty HKCU "${MANUKEY}"
    ; WebView2 lets go of its files a little after Torii is gone.
    StrCpy $R0 0
    ${Do}
      Call un.DeleteData
      IntOp $R0 $R0 + 1
      ${IfNot} ${FileExists} "$LOCALAPPDATA\${BUNDLEID}\*.*"
      ${AndIfNot} ${FileExists} "${DATA}\*.*"
        ${ExitDo}
      ${EndIf}
      Sleep 500
    ${LoopUntil} $R0 >= 10
  ${EndIf}
  RMDir "$INSTDIR"
SectionEnd
