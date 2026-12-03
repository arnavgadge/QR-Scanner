/**
 * Log lines to files, for bug reports: <app data>\logs\app.log, rotated at 5 MB into app.1.log …
 * app.4.log (5 files at most, the oldest dropped). Admin › Stations › Export diagnostics zips them.
 *
 * The log calls themselves never include passwords, pairing codes, recovery codes, tokens or
 * serials (see src/log.ts). redact() is a safety net on top: anything that looks like a secret
 * is masked before it reaches the disk.
 */
import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { LogSink } from '../log';

export const LOG_FILE = 'app.log';
export const MAX_BYTES = 5 * 1024 * 1024;
export const KEEP_FILES = 5;

/** Masks values of secret-looking keys, and any stand-alone 6-digit number (a pairing code). */
export function redact(line: string): string {
  return line
    .replace(
      /\b(password|passcode|code|recovery\w*|token|secret|session)(["']?\s*[:=]\s*["']?)[^\s"',;)}]+/gi,
      '$1$2***',
    )
    .replace(/(?<![\w-])\d{6}(?![\w-])/g, '******');
}

/** The log files, newest first (app.log, app.1.log, …), as they exist in `dir`. */
export function logFiles(dir: string): string[] {
  const names = [LOG_FILE, ...Array.from({ length: KEEP_FILES - 1 }, (_, i) => `app.${i + 1}.log`)];
  return names.filter((n) => existsSync(join(dir, n)));
}

function rotate(dir: string): void {
  rmSync(join(dir, `app.${KEEP_FILES - 1}.log`), { force: true });
  for (let i = KEEP_FILES - 2; i >= 1; i--) {
    const from = join(dir, `app.${i}.log`);
    if (existsSync(from)) renameSync(from, join(dir, `app.${i + 1}.log`));
  }
  renameSync(join(dir, LOG_FILE), join(dir, 'app.1.log'));
}

/** A sink writing to <dir>/app.log with rotation. Never throws: logging must not break the app. */
export function fileSink(dir: string, maxBytes = MAX_BYTES): LogSink {
  let size = -1; // unknown until the first write
  let failed = false;
  return (level, scope, message) => {
    try {
      const line =
        redact(`${new Date().toISOString()} ${level.toUpperCase()} [${scope}] ${message}`) + '\n';
      const bytes = Buffer.byteLength(line);
      if (size < 0) {
        mkdirSync(dir, { recursive: true });
        const file = join(dir, LOG_FILE);
        size = existsSync(file) ? statSync(file).size : 0;
      }
      if (size > 0 && size + bytes > maxBytes) {
        rotate(dir);
        size = 0;
      }
      appendFileSync(join(dir, LOG_FILE), line);
      size += bytes;
      failed = false;
    } catch (e) {
      size = -1; // re-read the size next time (the folder may have been moved)
      if (!failed) console.error(`could not write the log file in ${dir}: ${String(e)}`);
      failed = true;
    }
  };
}

/** Sends every line to all the given sinks. */
export function teeSink(...sinks: LogSink[]): LogSink {
  return (level, scope, message) => {
    for (const s of sinks) s(level, scope, message);
  };
}
