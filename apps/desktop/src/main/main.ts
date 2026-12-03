/**
 * VICIMUS Serial Station - Electron main process.
 *  - One window with the existing UI (built with `vite --mode desktop`), locked down: no Node in
 *    the page, context isolation, sandbox, and every request that is not a local file is cancelled
 *    (the app makes no internet requests; all assets are bundled).
 *  - Server mode starts with Windows and keeps running in the system tray when the window closes.
 *  - Labels print silently on the printer chosen once for this computer.
 *  - Log files (for bug reports) in <app data>\logs; Admin › Stations › Export diagnostics.
 */
import { writeFileSync } from 'node:fs';
import { hostname, release, version as osVersion } from 'node:os';
import { dirname, join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, session, Tray } from 'electron';
import { msg } from '../../../web/src/i18n/core';
import type { DesktopEvent } from '../../../web/src/desktop/bridge';
import type { OpName, WireResult } from '../../../web/src/desktop/protocol';
import { describeError, logger, setLogSink } from '../log';
import { electronRuntimeDeps, loadConfig, saveConfig } from './config';
import { diagnosticsFileName, diagnosticsZip } from './diagnostics';
import { fileSink, teeSink } from './logFile';
import { publicNetworks, readConnectionProfiles } from './network';
import { printerFor } from './printer';
import { resetComputer } from './resetComputer';
import { Runtime } from './runtime';
import { cameraReaderAvailable, readSerial } from './serialReader';

const APP_NAME = 'VICIMUS Serial Station';

// Testing aid: VICIMUS_PROFILE=<name> keeps settings (and the single-instance lock) in a separate
// folder, so a main computer and a station can run side by side on one PC.
const profile = process.env.VICIMUS_PROFILE?.replace(/[^\w-]/g, '');
if (profile) app.setPath('userData', join(app.getPath('appData'), `${APP_NAME} (${profile})`));
const startedHidden = process.argv.includes('--background');

// Every log line also goes to <app data>\logs\app.log (rotated: 5 files of 5 MB at most).
const logsDir = join(app.getPath('userData'), 'logs');
const terminalSink = setLogSink(() => undefined);
setLogSink(teeSink(terminalSink, fileSink(logsDir)));
const log = logger('app');

/** How often Windows' network category is checked again (the Wi-Fi can change). */
const NETWORK_CHECK_MS = 5 * 60_000;

let window: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;

// Created when the app is ready (it reads this computer's settings from the profile folder).
let runtime: Runtime | undefined;

const assetPath = (...p: string[]) => join(__dirname, '..', ...p);
const appIcon = () => nativeImage.createFromPath(assetPath('icon.png'));

function createWindow() {
  window = new BrowserWindow({
    width: 1280,
    height: 900,
    minWidth: 900,
    minHeight: 640,
    show: false,
    title: APP_NAME,
    icon: appIcon(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: assetPath('main', 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  Menu.setApplicationMenu(null);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) e.preventDefault();
  });
  void window.loadFile(assetPath('renderer', 'index.html'));
  window.once('ready-to-show', () => {
    if (!(startedHidden && runtime?.mode === 'server')) window?.show();
  });
  // Server: closing the window keeps the server running in the tray.
  window.on('close', (e) => {
    if (runtime?.mode === 'server' && !quitting) {
      e.preventDefault();
      window?.hide();
    }
  });
  window.on('closed', () => (window = null));
}

function showWindow() {
  if (!window) createWindow();
  window?.show();
  window?.focus();
}

/** The main computer and the backup keep running in the tray and (by default) start with Windows. */
const keepsRunning = (rt: Runtime | undefined) =>
  rt?.mode === 'server' || rt?.info().role === 'backup';

/**
 * Start with Windows, quietly, in the tray, unless an administrator turned it off (Admin ›
 * Stations). The same args are needed to remove the entry again on Windows.
 */
function applyLoginItem() {
  const on = loadConfig().startWithWindows !== false;
  app.setLoginItemSettings({ openAtLogin: on, args: ['--background'] });
}

function setupServerExtras() {
  applyLoginItem();
  if (tray) return;
  tray = new Tray(appIcon().resize({ width: 16, height: 16 }));
  tray.setToolTip(`${APP_NAME} (main computer)`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open', click: showWindow },
      { type: 'separator' },
      {
        label: 'Quit (stations will stop working)',
        click: async () => {
          const { response } = await dialog.showMessageBox({
            type: 'warning',
            buttons: ['Keep running', 'Quit'],
            defaultId: 0,
            cancelId: 0,
            message: 'Quit the main computer?',
            detail: 'While it is closed, no station can check or register serials.',
          });
          if (response === 1) {
            quitting = true;
            app.quit();
          }
        },
      },
    ]),
  );
  tray.on('double-click', showWindow);
}

const adminOnly = (): WireResult<never> => ({
  ok: false,
  error: {
    code: 'permission-denied',
    message: 'Administrator sign-in required',
    msg: msg('auth.noPermission'),
  },
});

async function exportDiagnostics(
  rt: Runtime,
): Promise<WireResult<{ fileName: string; path: string }>> {
  try {
    const info = rt.info();
    const now = new Date();
    const asResult = <T>(r: WireResult<T>): T | { error: string } =>
      r.ok ? r.data : { error: `${r.error.code}: ${r.error.message}` };
    const [stations, counts] = await Promise.all([
      rt.call('nodes.list', {}).then(asResult),
      rt.call('diagnostics.counts', {}).then(asResult),
    ]);
    const zipped = diagnosticsZip(
      {
        logsDir,
        // Written by the installer (build-resources/installer.nsh) next to the installed .exe.
        installerLog: app.isPackaged ? join(dirname(process.execPath), 'installer.log') : undefined,
        info: {
          exportedAt: now.toISOString(),
          appVersion: app.getVersion(),
          packaged: app.isPackaged,
          electron: process.versions.electron,
          node: process.versions.node,
          windows: `${osVersion()} (${release()}, ${process.arch})`,
          computerName: hostname(),
          mode: info.mode,
          role: info.role,
          term: info.term,
          stationName: info.stationName,
          connection: info.connection,
          serverAddress: info.serverAddress,
          lanAddresses: info.lanAddresses,
          publicNetworks: info.publicNetworks,
          startWithWindows: keepsRunning(rt) ? loadConfig().startWithWindows !== false : null,
          cameraModel: cameraReaderAvailable(),
          backupCopy: info.backupCopy,
        },
        stations,
        counts,
      },
      now,
    );
    const fileName = diagnosticsFileName(hostname(), now);
    const path = join(app.getPath('desktop'), fileName);
    writeFileSync(path, zipped);
    log.info(`diagnostics saved: ${path}`);
    return { ok: true, data: { fileName, path } };
  } catch (e) {
    log.error(`could not export diagnostics: ${describeError(e)}`);
    return {
      ok: false,
      error: { code: 'unknown', message: describeError(e), msg: msg('errors.generic') },
    };
  }
}

function registerIpc(rt: Runtime) {
  ipcMain.handle('desktop:info', () => rt.info());
  ipcMain.handle('desktop:signedIn', () => rt.signedIn());
  ipcMain.handle('desktop:call', (_e, op: OpName, input: unknown) => rt.call(op, input as never));
  ipcMain.handle('desktop:setupServer', async () => {
    const r = await rt.setupServer();
    if (r.ok) setupServerExtras();
    return r;
  });
  ipcMain.handle('desktop:startDiscovery', () => rt.startDiscovery());
  ipcMain.handle('desktop:stopDiscovery', () => rt.stopDiscovery());
  ipcMain.handle('desktop:pairStation', (_e, input) => rt.pairStation(input));
  ipcMain.handle('desktop:resetPairing', () => rt.resetPairing());
  ipcMain.handle('desktop:resetComputer', () => resetComputer(rt));
  ipcMain.handle('desktop:promote', async (_e, input) => {
    const r = await rt.promote(input);
    if (r.ok) setupServerExtras(); // now the main computer: keeps running in the tray
    return r;
  });
  ipcMain.handle('desktop:handover', (_e, input) => rt.handover(input));

  ipcMain.handle('desktop:listPrinters', async (e) =>
    (await e.sender.getPrintersAsync()).map((p) => p.name).sort((a, b) => a.localeCompare(b)),
  );
  ipcMain.handle('desktop:cameraReaderAvailable', () => cameraReaderAvailable());
  ipcMain.handle('desktop:readSerial', (_e, image, line, context) =>
    readSerial(image, line === 2 ? 2 : 1, context),
  );
  ipcMain.handle('desktop:getStartWithWindows', () =>
    keepsRunning(rt) ? loadConfig().startWithWindows !== false : null,
  );
  ipcMain.handle('desktop:setStartWithWindows', (_e, on: unknown): WireResult<null> => {
    if (!rt.signedIn()) return adminOnly();
    if (!keepsRunning(rt)) {
      return {
        ok: false,
        error: {
          code: 'invalid-data',
          message: 'Not the main computer',
          msg: msg('errors.unsupported'),
        },
      };
    }
    saveConfig({ ...loadConfig(), startWithWindows: on === true });
    applyLoginItem();
    log.info(`start with Windows: ${on === true ? 'on' : 'off'}`);
    return { ok: true, data: null };
  });
  ipcMain.handle('desktop:exportDiagnostics', () =>
    rt.signedIn() ? exportDiagnostics(rt) : adminOnly(),
  );
  ipcMain.handle('desktop:getPrinter', () => loadConfig().printer || null);
  // Saved in THIS computer's config.json: every station chooses its own printer.
  ipcMain.handle('desktop:setPrinter', (_e, name: unknown): WireResult<null> => {
    if (!rt.signedIn()) return adminOnly();
    const printer = typeof name === 'string' && name.trim() ? name : null;
    saveConfig({ ...loadConfig(), printer });
    log.info(`label printer: ${printer ?? "Windows' default"}`);
    return { ok: true, data: null };
  });
  ipcMain.handle(
    'desktop:printLabel',
    async (e, size: { width: number; height: number }): Promise<WireResult<null>> => {
      // This computer's printer (saved on this computer only); none chosen = Windows' default.
      const saved = loadConfig().printer || null;
      const printer = printerFor(saved, (await e.sender.getPrintersAsync()).length);
      if (!printer) {
        log.error('printing failed: this computer has no printer');
        return {
          ok: false,
          error: { code: 'invalid-data', message: 'No printer', msg: msg('print.noPrinter') },
        };
      }
      const width = Math.round(Number(size.width) * 1000); // microns
      const height = Math.round(Number(size.height) * 1000);
      return new Promise((resolve) => {
        // Silent: no dialog. The print stylesheet shows only the label; no margins, headers or footers.
        e.sender.print(
          {
            silent: true,
            ...printer,
            printBackground: true,
            color: false,
            margins: { marginType: 'none' },
            pageSize: { width, height },
            landscape: false,
            copies: 1,
          },
          (success, failureReason) => {
            if (!success)
              log.error(
                `printing on "${saved ?? "Windows' default printer"}" failed: ${failureReason || 'no reason given'}`,
              );
            resolve(
              success
                ? { ok: true, data: null }
                : {
                    ok: false,
                    error: {
                      code: 'unknown',
                      message: failureReason || 'Print failed',
                      msg: msg('print.failed'),
                    },
                  },
            );
          },
        );
      });
    },
  );
}

/** No internet: the page may load only its own bundled files. */
function blockNetwork() {
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const allowed = /^(file|devtools|data|blob):/.test(details.url);
    callback({ cancel: !allowed });
  });
  // The only permission the page gets: the camera (video, never the microphone), for the app's
  // own page, to read serials at a station.
  const ownPage = (url: string | undefined) => !!url && url.startsWith('file://');
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) => {
    const types = 'mediaTypes' in details ? (details.mediaTypes ?? []) : [];
    callback(
      permission === 'media' &&
        ownPage(details.requestingUrl) &&
        types.length > 0 &&
        types.every((t) => t === 'video'),
    );
  });
  session.defaultSession.setPermissionCheckHandler(
    (_wc, permission, requestingOrigin) => permission === 'media' && ownPage(requestingOrigin),
  );
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
  app.on('before-quit', () => (quitting = true));
  app.whenReady().then(async () => {
    app.setAppUserModelId('com.vicimus.serialstation');
    log.info(
      `VICIMUS Serial Station ${app.getVersion()} on ${osVersion()} (${release()}); settings folder: ${app.getPath('userData')}${profile ? ` (profile "${profile}")` : ''}`,
    );
    runtime = new Runtime(
      app.getVersion(),
      (event: DesktopEvent) => window?.webContents.send('desktop:event', event),
      electronRuntimeDeps(),
    );
    blockNetwork();
    registerIpc(runtime);
    try {
      await runtime.start();
    } catch (e) {
      dialog.showErrorBox(APP_NAME, `The app could not start: ${(e as Error).message}`);
    }
    // The main computer and the backup keep running in the tray (the backup is copying data).
    if (keepsRunning(runtime)) setupServerExtras();
    createWindow();
    // Windows marks some networks Public, where the firewall rules don't apply: tell admins.
    const rt = runtime;
    const checkNetwork = async () =>
      rt.setPublicNetworks(publicNetworks(await readConnectionProfiles()));
    void checkNetwork();
    setInterval(() => void checkNetwork(), NETWORK_CHECK_MS);
  });
  app.on('window-all-closed', () => {
    if (!keepsRunning(runtime)) app.quit();
  });
  app.on('will-quit', (e) => {
    e.preventDefault();
    void (runtime ? runtime.stop() : Promise.resolve()).finally(() => app.exit(0));
  });
}
