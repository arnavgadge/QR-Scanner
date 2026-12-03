; VICIMUS Serial Station - extra installer steps (electron-builder NSIS include).
; The installer runs elevated (per-machine install), so these succeed without extra prompts.
;
; Firewall: inbound rules for this program only, on Private and Domain networks (never Public):
;   - TCP 47820: the main computer's server (SERVER_PORT in apps/web/src/desktop/protocol.ts)
;   - UDP 5353:  mDNS, how stations find the main computer
; The network's category is NOT changed here. If Windows marked the Wi-Fi as Public, the app
; shows administrators a message explaining how to set it to Private (docs/INSTALL.md).
;
; Visual C++ runtime: the camera reader (onnxruntime) needs MSVCP140/VCRUNTIME140, which a clean
; Windows may not have. Microsoft's vc_redist.x64.exe is embedded (CI downloads it and checks its
; Microsoft signature into redist/) and installed silently. If that fails, the install goes on:
; everything but the camera works. The result is written to $INSTDIR\installer.log (included in
; the diagnostics zip).
;
; Data: the app's data lives in %APPDATA%\VICIMUS Serial Station and is never touched by the
; installer or uninstaller (package.json: nsis.deleteAppDataOnUninstall = false), so upgrades and
; uninstalls keep the database.

!define VICIMUS_EXE "$INSTDIR\VICIMUS Serial Station.exe"
!define VICIMUS_VCREDIST "${PROJECT_DIR}\redist\vc_redist.x64.exe"

!macro vicimusRemoveFirewallRules
  ; Current rules, and the single rule earlier installers added.
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="VICIMUS Serial Station (TCP)"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="VICIMUS Serial Station (mDNS)"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="VICIMUS Serial Station"'
!macroend

; Appends one line to $INSTDIR\installer.log.
!macro vicimusInstallLog text
  Push $9
  FileOpen $9 "$INSTDIR\installer.log" a
  FileSeek $9 0 END
  FileWrite $9 "${text}$\r$\n"
  FileClose $9
  Pop $9
!macroend

!macro vicimusInstallVcRuntime
  !if /FileExists "${VICIMUS_VCREDIST}"
    Push $0
    File "/oname=$PLUGINSDIR\vc_redist.x64.exe" "${VICIMUS_VCREDIST}"
    ClearErrors
    ExecWait '"$PLUGINSDIR\vc_redist.x64.exe" /install /quiet /norestart /log "$TEMP\vicimus_vc_redist.log"' $0
    ${if} ${Errors}
      !insertmacro vicimusInstallLog "Visual C++ runtime: could not start vc_redist.x64.exe (camera reading may not work)"
    ${elseif} $0 == 0
      !insertmacro vicimusInstallLog "Visual C++ runtime: installed (exit code 0)"
    ${elseif} $0 == 1638
      !insertmacro vicimusInstallLog "Visual C++ runtime: same or newer version already installed (exit code 1638)"
    ${elseif} $0 == 3010
      !insertmacro vicimusInstallLog "Visual C++ runtime: installed, Windows needs a restart to finish (exit code 3010)"
    ${else}
      !insertmacro vicimusInstallLog "Visual C++ runtime: FAILED with exit code $0 (camera reading may not work; details in $TEMP\vicimus_vc_redist.log)"
    ${endif}
    Delete "$PLUGINSDIR\vc_redist.x64.exe"
    Pop $0
  !else
    ; Client installers are built by CI only, whose "Visual C++ runtime" step fails the build when
    ; the file is missing or not signed by Microsoft. (!echo, not !warning: electron-builder runs
    ; makensis with -WX, so a warning would stop local test builds.)
    !echo "redist\vc_redist.x64.exe not found: this installer will NOT install the Visual C++ runtime (local test build only)"
    !insertmacro vicimusInstallLog "Visual C++ runtime: not included in this installer (test build)"
  !endif
!macroend

!macro customInstall
  !insertmacro vicimusInstallLog "VICIMUS Serial Station ${VERSION} installed"
  !insertmacro vicimusRemoveFirewallRules
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="VICIMUS Serial Station (TCP)" dir=in action=allow program="${VICIMUS_EXE}" protocol=TCP localport=47820 profile=private,domain enable=yes'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="VICIMUS Serial Station (mDNS)" dir=in action=allow program="${VICIMUS_EXE}" protocol=UDP localport=5353 profile=private,domain enable=yes'
  !insertmacro vicimusInstallVcRuntime
!macroend

!macro customUnInstall
  ; Also runs during an upgrade (the old version's uninstaller); customInstall adds the rules again.
  ; The Visual C++ runtime stays: it is a shared Windows component other programs may use.
  !insertmacro vicimusRemoveFirewallRules
!macroend
