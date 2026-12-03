/**
 * The desktop app's bridge between the page (renderer) and Electron's main process, exposed by the
 * preload script as `window.desktop`. Absent in the web app. The page never talks to the network
 * itself in the desktop app: every server call, credential and session lives in the main process.
 */
import type { ConnectionState } from '../data/DataService';
import type { OpIn, OpName, OpOut, ServerEvent, WireResult } from './protocol';

export type DesktopMode = 'server' | 'node';

export interface DesktopInfo {
  /** null until first-run setup is done. */
  mode: DesktopMode | null;
  appVersion: string;
  stationName: string;
  connection: ConnectionState;
  serverId: string | null;
  /** Shown only in Advanced sections. */
  serverAddress: string | null;
  /** Server mode: this computer's addresses and the database file location. */
  lanAddresses: string[];
  dbFile: string | null;
  /**
   * main     the main computer
   * retired  was the main computer; a backup was promoted (hand over, then become a station)
   * backup   a station that is the backup main computer
   * station  any other station
   */
  role: 'main' | 'retired' | 'backup' | 'station' | null;
  term: number;
  /**
   * Connected networks Windows marks as Public (their names): the firewall rules don't apply
   * there, so stations and the main computer can't find each other. Empty when all is well.
   */
  publicNetworks: string[];
  /** On the backup: its copy of the data. */
  backupCopy: {
    receiving: boolean;
    lastCopiedAt: string | null;
    /** Has every change of the main computer right now. */
    complete: boolean;
    /** Ever had a complete copy (false: most data may be missing). */
    everComplete: boolean;
    /** While the first full copy arrives: 0–99, else null. */
    copyProgress: number | null;
  } | null;
}

export interface PromoteInput {
  /** Not asked any more (one admin password); an email, if given, picks that administrator. */
  email?: string;
  /** The administrator's password, or the recovery code with a new password. */
  password?: string;
  recoveryCode?: string;
  newPassword?: string;
  /** Ticked "I understand recent serials may be missing" (needed unless a planned switch). */
  understood: boolean;
}

export interface DiscoveredServer {
  serverId: string;
  /** Short display form of the server ID (no address is ever shown during setup). */
  label: string;
  /** The main computer's name (its computer name), '' if unknown. */
  name: string;
  host: string;
  port: number;
}

export interface SignedIn {
  uid: string;
  email: string;
}

export type DesktopEvent =
  | { type: 'connection'; state: ConnectionState }
  | { type: 'auth'; user: SignedIn | null }
  | { type: 'server'; event: ServerEvent }
  | { type: 'discovery'; servers: DiscoveredServer[] }
  /** This computer's role or backup copy changed: re-read info(). */
  | { type: 'cluster' };

/** A serial line from the camera, already resized to 48 pixels high (RGBA, row by row). */
export interface SerialLineImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type ReadSerialResult =
  | {
      ok: true;
      /** The serial to show: the reading after the silent look-alike correction. */
      text: string;
      /** The reading before correction. */
      raw: string;
      confidence: number;
      corrected: boolean;
      /** Fits the serial pattern. When false the operator is shown a warning to check it. */
      matchesPattern: boolean;
    }
  | { ok: false; reason: 'model-missing' | 'bad-image' | 'failed' };

export interface DesktopBridge {
  info(): Promise<DesktopInfo>;
  on(listener: (event: DesktopEvent) => void): () => void;

  // ---- first-run setup ----
  /**
   * This computer becomes the main computer: no administrator yet (the first "Admin" click
   * creates the password), the default companies on a brand-new database.
   */
  setupServer(): Promise<WireResult<null>>;
  startDiscovery(): Promise<void>;
  stopDiscovery(): Promise<void>;
  /** Pairs with the 6-digit code; the station is named on the station setup screen next. */
  pairStation(input: { server: DiscoveredServer; code: string }): Promise<WireResult<null>>;
  /** After this computer was removed by an administrator: forget the pairing, back to setup. */
  resetPairing(): Promise<void>;
  /**
   * "Start over": moves this computer's settings and data into a backup folder and restarts at the
   * first screen (choose main computer or station). `ok: false` when it could not be done.
   */
  resetComputer(): Promise<{ ok: boolean; backupDir: string | null }>;

  // ---- backup main computer ----
  /** On the backup: become the main computer. A new recovery code if one was used. */
  promote(input: PromoteInput): Promise<WireResult<{ recoveryCode: string | null }>>;
  /**
   * On a former main computer: send the new main computer what it may be missing, then become a
   * station (re-using this computer's pairing). Confirmed with an administrator's password.
   */
  handover(input: {
    email?: string;
    password: string;
  }): Promise<WireResult<import('./protocol').HandoverResult>>;

  // ---- data (main adds the station credential and the person's session) ----
  call<K extends OpName>(op: K, input: OpIn<K>): Promise<WireResult<OpOut<K>>>;
  signedIn(): Promise<SignedIn | null>;

  // ---- printing on this station (the choice is saved on this computer only) ----
  listPrinters(): Promise<string[]>;
  /** null = none chosen (Windows' default printer is used). */
  getPrinter(): Promise<string | null>;
  /** '' = back to Windows' default printer. Administrators only. */
  setPrinter(name: string): Promise<WireResult<null>>;
  /** Prints the page's current print layout silently on the chosen printer, at this paper size. */
  printLabel(sizeMm: { width: number; height: number }): Promise<WireResult<null>>;

  // ---- camera reading on this station (the model is bundled; nothing leaves this computer) ----
  /** False when the app was built without the recognition model. */
  cameraReaderAvailable(): Promise<boolean>;
  /**
   * `line` 2 = the engraving's second line (default 1, the serial): it has its own pattern.
   * `context`: optionally a JPEG data URL of the whole guide box, kept with the saved readings for
   * review (see the camera-debug folder).
   */
  readSerial(image: SerialLineImage, line?: 1 | 2, context?: string): Promise<ReadSerialResult>;

  // ---- this computer (administrators only; refused without an admin sign-in) ----
  /** Main computer / backup: start quietly with Windows (on by default). null elsewhere. */
  getStartWithWindows(): Promise<boolean | null>;
  setStartWithWindows(on: boolean): Promise<WireResult<null>>;
  /** Saves a diagnostics zip on the Desktop; returns its file name. */
  exportDiagnostics(): Promise<WireResult<{ fileName: string; path: string }>>;
}

declare global {
  interface Window {
    desktop?: DesktopBridge;
  }
}

/** The bridge, or null in the web app. */
export function desktopBridge(): DesktopBridge | null {
  return typeof window !== 'undefined' && window.desktop ? window.desktop : null;
}
