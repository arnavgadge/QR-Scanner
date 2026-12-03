# Installing VICIMUS Serial Station

VICIMUS Serial Station runs on Windows 10 or Windows 11 (64-bit). You install the same program on
every computer:

- **one main computer**, which keeps all the records, and
- **stations**, which scan serials and print labels.

All the computers must be on the **same office network** (the same Wi-Fi or the same wired
network). The app does not need the internet.

You need a Windows administrator password on each computer, once, to install.

---

## 1. Download

Download the installer and its checksum file from:

**<DOWNLOAD_URL>**

You get two files (`X.Y.Z` is the version number):

- `VICIMUS-Serial-Station-Setup-X.Y.Z.exe`: the installer
- `VICIMUS-Serial-Station-Setup-X.Y.Z.exe.sha256`: its checksum

### Check the download (recommended)

The checksum proves the installer arrived complete and unchanged.

1. Open the **Start** menu, type `PowerShell` and open **Windows PowerShell**.
2. Type the following (use your version number) and press Enter:

   ```powershell
   Get-FileHash "$env:USERPROFILE\Downloads\VICIMUS-Serial-Station-Setup-X.Y.Z.exe"
   ```

3. Open the `.sha256` file with Notepad. The long code at the start of that file must be the
   same as the **Hash** that PowerShell shows. Capital or small letters don't matter.

If the codes are different, don't install. Download again, or contact us.

---

## 2. Install

1. Double-click `VICIMUS-Serial-Station-Setup-X.Y.Z.exe`.
2. Windows may show a blue box: **"Windows protected your PC"**. This happens because the
   installer is new to Windows. It doesn't mean something is wrong.
   - Click **More info**.
   - Check that the app name is `VICIMUS-Serial-Station-Setup-X.Y.Z.exe`.
   - Click **Run anyway**.
3. Windows asks **"Do you want to allow this app to make changes to your device?"** Click
   **Yes**. (If you are not an administrator, enter an administrator's password.)
4. The installer runs by itself, with no further questions. It may take a minute: it also
   installs the **Microsoft Visual C++ Runtime**, which the camera reader needs (skipped if the
   computer already has it). When it finishes, the app opens. You find it later as
   **VICIMUS Serial Station** on the Desktop and in the Start menu.

If Windows later asks to **restart** to finish installing the Visual C++ Runtime, restart when
convenient. Everything except reading serials with the camera works before the restart.

The Visual C++ Runtime stays installed if you uninstall the app: other programs may use it.

### Firewall

The installer allows the app through the Windows Firewall, **on Private and work (domain)
networks only**, so the computers can find each other. Nothing is opened on public networks
(cafés, hotels).

If Windows still shows **"Windows Defender Firewall has blocked some features of this app"**:
tick **Private networks**, leave **Public networks** unticked, and click **Allow access**.

---

## 3. Set the office network to "Private"

Windows sometimes marks a new network as **Public**. On a Public network the computers **cannot
find each other**. When this happens, the app shows a red message on the admin pages with the
network's name.

Do this on **every** computer.

**Windows 11**

1. Open **Start › Settings › Network & internet**.
2. Click **Wi-Fi** (or **Ethernet** for a cable), then your office network's name
   (or **"<name> properties"**).
3. Under **Network profile type**, choose **Private network**.

**Windows 10**

1. Open **Start › Settings › Network & Internet**.
2. Click **Wi-Fi** (or **Ethernet**), then your office network's name.
3. Under **Network profile**, choose **Private**.

The red message in the app disappears within a few minutes.

---

## 4. First start

The first time the app opens, it asks: **Main computer** or **Station**.

- Choose **Main computer** on **one** computer only. Create the administrator account. Write down
  the **recovery code** it shows and keep it somewhere safe.
- Choose **Station** on every other computer. On the main computer, open
  **Admin › Stations › Add station**. It shows a 6-digit code. Type that code on the station.
- On each station, choose the label printer once: **This computer › Label printer**.

---

## 5. The main computer: always on, always the same Windows account

Stations can only register serials while the main computer is running. So:

- **Never let it sleep.** Open **Settings › System › Power** (Windows 10: **Power & sleep**) and
  set sleep to **Never** when plugged in. On a laptop, also set **Control Panel › Power Options ›
  Choose what closing the lid does** to **Do nothing** when plugged in.
- **Always sign in with the same Windows account.** The records are stored in that Windows
  account's folder, and the app starts automatically when **that account** signs in. Signing in
  with another account starts the app without the records.
- The app **starts with Windows** and keeps running in the system tray (near the clock), even when
  you close its window. An administrator can change this in **Admin › Stations › This computer ›
  Start with Windows**. Leave it on.
- To quit the main computer's app on purpose, right-click its tray icon and choose **Quit**.

---

## 6. Updating to a new version

All computers must run the **same version**. A station with a different version shows "Update
needed" and cannot register serials.

**Back up first.** Do this on the main computer (and on the backup main computer, if you have
one):

1. Right-click the app's icon in the system tray (near the clock) and choose **Quit**.
2. Press **Windows key + R**, type `%APPDATA%` and press Enter.
3. Copy the folder **VICIMUS Serial Station** to a USB stick or another safe place. Name the copy
   with today's date, for example `VICIMUS Serial Station backup 2026-12-03`.

**Then update.** On every computer, run the new installer, exactly as in step 2. Don't uninstall
the old version first. The installer replaces the program and **keeps all records and settings**.
Update the main computer first, then the stations.

---

## 7. Uninstalling

Open **Settings › Apps**, find **VICIMUS Serial Station** and click **Uninstall**. The records
and settings are **kept** in `%APPDATA%\VICIMUS Serial Station`. If you install again, everything
is still there. To remove them for good, delete that folder (back it up first if unsure).

---

## 8. If something goes wrong

On the computer with the problem, sign in to the admin pages:

1. Open **Admin › Stations › This computer** and click **Export diagnostics**.
2. A zip file named `VICIMUS-diagnostics-...zip` appears on the Desktop. Send it to us with a
   short description of what happened.

The zip contains the app's log files, the app and Windows versions, the list of stations and how
many records there are. It contains **no serial numbers, no records and no passwords**.

The app's version number is shown at the bottom of every admin page. Please include it when you
contact us.
