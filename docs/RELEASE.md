# Releasing VICIMUS Serial Station (Windows)

**Only the installer built by CI (`.github/workflows/build-windows.yml`) is ever given to the
client.** It is built on Windows, its native modules are rebuilt for the app's Electron version,
its icon, product name and version are embedded in the `.exe`, and its tests and bundle checks
must pass. An installer built on macOS (`npm run dist:win`) is **for local checks only**. Never
send one to a client.

---

## The camera model

The OCR model is not in git. CI downloads it from a release of this repository and checks both
files against the SHA-256s pinned in `.github/workflows/build-windows.yml` (`MODEL_SHA256`,
`DICT_SHA256`). A different file stops the build.

| | |
|---|---|
| Release tag | `model-run2-epoch09` (pre-release) |
| Model | Round 2, epoch 9: weights identical to `epoch_09.pdparams` (verified by Arnav) |
| `rec.onnx` | 22,331,827 bytes, SHA-256 `1fb32512b1d0580f8ebb60d63387759f8478b48726ddc97086cc852c5308b34e` |
| `dict.txt` | 108 bytes (`0`–`9`, `A`–`Z`, one per line, CRLF), SHA-256 `028ef7dd82cc5ef6be06cb21de805e589193fd11f0bb86ab90a2bd76aa83500d` |

Locally the files live in `ml/models/run2_epoch09/` (gitignored), where `npm run build` finds them.

### Creating the model release (once)

Needs write access to the repository. From the repository root:

```sh
gh release create model-run2-epoch09 \
  ml/models/run2_epoch09/rec.onnx ml/models/run2_epoch09/dict.txt \
  --prerelease --title "OCR model: round 2, epoch 9" \
  --notes "Camera model for the desktop app. Not an app release."

# check what was uploaded
gh release download model-run2-epoch09 -D /tmp/model-check
shasum -a 256 /tmp/model-check/*     # must equal the two SHA-256s above
```

The release must be **published** (a pre-release is fine; a draft is not), so CI can download it.
Pre-release keeps it from being shown as the latest app release.

### Changing the model

A new model gets a new release tag (for example `model-run3-epochNN`). Upload `rec.onnx` and
`dict.txt` to it, then change `MODEL_TAG`, `MODEL_SHA256` and `DICT_SHA256` in the workflow
together, and update the table above. `dict.txt` must list `0`–`9` then `A`–`Z`, one character
per line: the build fails on anything else.

---

## Cutting a release

1. **Bump the version** (it is shown to clients and must match the tag):

   ```sh
   cd apps/desktop
   npm version 1.0.1 --no-git-tag-version   # updates package.json and package-lock.json
   ```

2. **Commit** the change, and push it to `main`.
3. **Tag and push the tag.** The tag starts the workflow:

   ```sh
   git tag v1.0.1
   git push origin v1.0.1
   ```

   The workflow fails at once if the tag and `package.json` disagree.
4. **Wait for the run** (GitHub › Actions › *Build Windows installer*, about 15–25 minutes). The
   run's summary shows the installer's SHA-256 and the Visual C++ runtime that was embedded
   (version, SHA-256, signer). The *Report native module DLL dependencies* step lists the DLLs
   each native module needs: onnxruntime's Visual C++ DLLs are expected (the installer installs
   the runtime); anything else new needs a look before release.
5. **Download the artifact** `VICIMUS-Serial-Station-1.0.1-windows` from the run page (or
   `gh run download <run-id>`) and unzip it. It contains:
   - `VICIMUS-Serial-Station-Setup-1.0.1.exe`
   - `VICIMUS-Serial-Station-Setup-1.0.1.exe.sha256`
6. **Check it:** `shasum -a 256 -c VICIMUS-Serial-Station-Setup-1.0.1.exe.sha256` must print `OK`.
7. **Run the clean machine check** below, at least for the first release and for any release
   that changes the installer, Electron, or a native module (`better-sqlite3`,
   `onnxruntime-node`).
8. **Upload both files** to the download location, and make sure the link in
   [INSTALL.md](INSTALL.md) (`<DOWNLOAD_URL>`) points to it.

Workflow artifacts are deleted after 30 days. The download location is the permanent copy.

### Test builds

Actions › *Build Windows installer* › **Run workflow** builds any branch without a tag. Use this
for testing (for example, the upgrade check below with a version like `1.0.1-rc.1`). Test builds
are not for clients.

### Maintenance notes

- `apps/desktop/package.json` › `allowScripts` lists the exact versions of the packages allowed to
  run install scripts (`better-sqlite3`, `onnxruntime-node`, `esbuild`, …). After upgrading one,
  run `npm approve-scripts <package>` again, or newer npm versions may skip its native build.
- **Code signing (later):** with a certificate, add repository secrets `WIN_CSC_LINK` (the .pfx,
  base64) and `WIN_CSC_KEY_PASSWORD`, and pass them as `CSC_LINK` / `CSC_KEY_PASSWORD` env vars
  to the *Make the installer* step. Without them, signing is skipped and SmartScreen shows
  "More info › Run anyway" (INSTALL.md explains this to the client).

---

## Clean machine check (before giving a release to the client)

Use **two Windows 10/11 machines (or VMs) on the same network**: one main computer and one
station. They must be clean: no Node, no Visual Studio, no developer tools, and **no
"Microsoft Visual C++ Redistributable"** under Settings › Apps (the installer must add it itself:
that is what check 12 proves). Install only the CI-built
installer, following [INSTALL.md](INSTALL.md) exactly as the client would.

Record the results:

| # | Check | Main | Station |
|---|-------|------|---------|
| 1 | Installer runs without errors (SmartScreen › More info › Run anyway, then UAC Yes) | | |
| 2 | Desktop/Start menu shortcut has the VICIMUS icon and the name "VICIMUS Serial Station" | | |
| 3 | `C:\Program Files\VICIMUS Serial Station\VICIMUS Serial Station.exe` › Properties › Details: product name, version X.Y.Z, VICIMUS icon | | |
| 4 | App opens | | |
| 4a | Main: one click on **Main computer** → straight on the scan page (no admin form, no station name). Station: pairing code → station name → scan page. Every later start: the scan page, no sign-in | | |
| 4b | Scan page shows only: serial input, Scan with camera, company badge (and picker when there are 2+ companies), result, recent scans, navbar (name, connection, language, **Admin**). No company, label, printer or station settings anywhere without the admin password | | |
| 4c | Main: first **Admin** click asks to **create the admin password** (8+ characters), shows the recovery code once, then Settings. Station before that: "create it on the main computer first". Afterwards: a password-only sign-in; **Logout** and the 15-minute auto sign-out return to the scan page | | |
| 4d | Settings › Companies shows **Dana** (barcode) and **TML** (QR), 70 × 35 mm, marked "Default, please confirm" until confirmed or edited. Labels & printer: no printer chosen = Windows default; the choice and **Test print** work on each computer separately | | |
| 5 | Firewall: `netsh advfirewall firewall show rule name="VICIMUS Serial Station (TCP)"` and `"… (mDNS)"` exist, Profiles `Domain,Private` | | |
| 6 | Main: after setup, `%APPDATA%\VICIMUS Serial Station\server\serials.db` exists | | — |
| 7 | **Station finds the main computer automatically** (no IP typed) | — | |
| 8 | **Pairing** with the 6-digit code works | | |
| 9 | **Register a serial** on the station: shown as new | — | |
| 10 | **Scan the same serial again: the duplicate is caught** | — | |
| 11 | **A label prints** on the station's printer | — | |
| 12 | Camera OCR: "Scan with camera" reads a serial, **and** `%APPDATA%\VICIMUS Serial Station\logs\app.log` has no `the camera model could not be loaded` line. Also: Settings › Apps lists "Microsoft Visual C++ 2015-2022 Redistributable (x64)", and `C:\Program Files\VICIMUS Serial Station\installer.log` says the runtime was installed (exit code 0, 1638 or 3010) | | |
| 13 | Admin › Settings › This computer › **Export diagnostics**: the zip appears on the Desktop; **open it in Windows Explorer** (double-click). It holds `logs\app.log`, `installer.log`, `info.json`, `stations.json`, `counts.json`, and no `serials.db` and no serials | | |
| 14 | Version shown at the bottom of the Settings pages | | |
| 15 | Set the network to **Public**, restart the app, open Settings: the red banner names the network; set it back to Private: the banner goes within 5 minutes | | |
| 16 | Main: restart Windows: the app starts in the tray by itself (Start with Windows) | | — |
| 17 | Double-click the shortcut while running: the same window comes to the front, no second copy | | |
| 18 | Install a **newer version** (test build) over it: records and pairing still there | | |
| 19 | **Uninstall:** the firewall rules are gone; `%APPDATA%\VICIMUS Serial Station` is still there | | |
| 20 | Reinstall after uninstalling: records and pairing still there | | |

**The Visual C++ runtime.** onnxruntime (the camera reader) needs the Visual C++ 2015–2022 runtime
(`MSVCP140*.dll`, `VCRUNTIME140*.dll`). CI downloads Microsoft's current `vc_redist.x64.exe`
(https://aka.ms/vs/17/release/vc_redist.x64.exe), checks that its Authenticode signature is valid
and from Microsoft Corporation (it is not pinned by hash: Microsoft updates it), and embeds it in
the installer, which runs it with `/install /quiet /norestart`. Exit codes 0, 1638 (same or newer
already installed) and 3010 (restart needed) count as success. Any other result does not stop the
install (everything but the camera works); it is written to `installer.log` in the install folder,
which the diagnostics zip includes, with Microsoft's own log in the installing user's `%TEMP%`
(`vicimus_vc_redist*.log`).

**If OCR fails on the clean machine (check 12):** check `installer.log`, then find the line
`the camera model could not be loaded` in `app.log`: it usually names the missing DLL.
