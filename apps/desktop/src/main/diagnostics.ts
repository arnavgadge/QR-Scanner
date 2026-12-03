/**
 * "Export diagnostics" (Admin › Stations): one zip on the Desktop to send with a bug report.
 *
 * Contains: the log files, the installer's log (installer.log: Visual C++ runtime result), info.json (app/Windows version, mode, role), stations.json (paired
 * computers: name, app version, last seen) and counts.json (rows per database table).
 * Never contains: the database, any serial or record, the camera-debug pictures, config.json
 * (credentials), certificates, passwords or codes. Logs are already redacted (logFile.ts).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PairedNode } from '../../../web/src/desktop/protocol';
import { logFiles } from './logFile';
import { zip, type ZipEntry } from './zip';

export interface DiagnosticsInput {
  logsDir: string;
  /** The installer's log next to the installed app (absent in development). */
  installerLog?: string;
  info: Record<string, unknown>;
  /** `{ error }` when they could not be read (e.g. the main computer is unreachable). */
  stations: PairedNode[] | { error: string };
  counts: Record<string, number> | { error: string };
}

/** Only what helps support; no operator names, no tokens. */
const stationSummary = (n: PairedNode) => ({
  id: n.id.slice(0, 8),
  name: n.name,
  appVersion: n.appVersion,
  isMainComputer: n.isServer,
  configured: n.configured,
  pairedAt: n.pairedAt,
  lastSeen: n.lastSeen,
});

export function diagnosticsEntries(input: DiagnosticsInput): ZipEntry[] {
  const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n';
  const entries: ZipEntry[] = logFiles(input.logsDir).map((name) => ({
    name: `logs/${name}`,
    data: readFileSync(join(input.logsDir, name)),
  }));
  if (input.installerLog && existsSync(input.installerLog)) {
    entries.push({ name: 'installer.log', data: readFileSync(input.installerLog) });
  }
  entries.push(
    { name: 'info.json', data: json(input.info) },
    {
      name: 'stations.json',
      data: json(
        Array.isArray(input.stations) ? input.stations.map(stationSummary) : input.stations,
      ),
    },
    { name: 'counts.json', data: json(input.counts) },
  );
  return entries;
}

export function diagnosticsZip(input: DiagnosticsInput, now = new Date()): Buffer {
  return zip(diagnosticsEntries(input), now);
}

/** VICIMUS-diagnostics-<computer>-2026-12-03-0842.zip (safe for any file system). */
export function diagnosticsFileName(computerName: string, now: Date): string {
  const safe = computerName.replace(/[^\w-]+/g, '_').slice(0, 40) || 'computer';
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
  return `VICIMUS-diagnostics-${safe}-${stamp}.zip`;
}
