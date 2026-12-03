; VICIMUS Serial Station - extra installer steps (electron-builder NSIS include).
; The installer runs elevated (per-machine install), so these succeed without extra prompts.
;
; Firewall: inbound rules for this program only, on Private and Domain networks (never Public):
;   - TCP 47820: the main computer's server (SERVER_PORT in apps/web/src/desktop/protocol.ts)
;   - UDP 5353:  mDNS, how stations find the main computer
; The network's category is NOT changed here. If Windows marked the Wi-Fi as Public, the app
; shows administrators a message explaining how to set it to Private (docs/INSTALL.md).
;
; Data: the app's data lives in %APPDATA%\VICIMUS Serial Station and is never touched by the
; installer or uninstaller (package.json: nsis.deleteAppDataOnUninstall = false), so upgrades and
; uninstalls keep the database.

!define VICIMUS_EXE "$INSTDIR\VICIMUS Serial Station.exe"

!macro vicimusRemoveFirewallRules
  ; Current rules, and the single rule earlier installers added.
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="VICIMUS Serial Station (TCP)"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="VICIMUS Serial Station (mDNS)"'
  nsExec::ExecToLog 'netsh advfirewall firewall delete rule name="VICIMUS Serial Station"'
!macroend

!macro customInstall
  !insertmacro vicimusRemoveFirewallRules
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="VICIMUS Serial Station (TCP)" dir=in action=allow program="${VICIMUS_EXE}" protocol=TCP localport=47820 profile=private,domain enable=yes'
  nsExec::ExecToLog 'netsh advfirewall firewall add rule name="VICIMUS Serial Station (mDNS)" dir=in action=allow program="${VICIMUS_EXE}" protocol=UDP localport=5353 profile=private,domain enable=yes'
!macroend

!macro customUnInstall
  ; Also runs during an upgrade (the old version's uninstaller); customInstall adds the rules again.
  !insertmacro vicimusRemoveFirewallRules
!macroend
