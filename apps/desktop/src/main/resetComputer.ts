/**
 * "Start over": takes this computer back to the first-run screen (choose Main computer or
 * Station). The app's own data is MOVED, not deleted, into a folder named reset-backup-<time>
 * inside the app data folder: config.json (mode, station name, pairing credential) and server/
 * (on a main computer: the database, certificate and the administrator accounts). Nothing is lost
 * by a wrong click: moving the two items back restores the computer.
 */
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';
import { logger } from '../log';
import type { Runtime } from './runtime';

const log = logger('reset');
const KEPT = ['config.json', 'server'] as const;

export interface ResetResult {
  ok: boolean;
  /** Where the old data was moved to. */
  backupDir: string | null;
}

/** Moves the app's data aside. The server and every connection must already be stopped. */
export function moveDataAside(userDataDir: string, now: Date): string | null {
  const present = KEPT.filter((name) => existsSync(join(userDataDir, name)));
  if (present.length === 0) return null;
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const backupDir = join(userDataDir, `reset-backup-${stamp}`);
  mkdirSync(backupDir, { recursive: true });
  for (const name of present) renameSync(join(userDataDir, name), join(backupDir, name));
  return backupDir;
}

export async function resetComputer(rt: Runtime): Promise<ResetResult> {
  try {
    await rt.stop(); // closes the server's database and every link first: files cannot be moved while open
    const backupDir = moveDataAside(app.getPath('userData'), new Date());
    log.info(`reset: data moved to ${backupDir ?? '(nothing to move)'}`);
    // Restart into the first-run screen. (`--background` would start hidden: drop it.)
    app.relaunch({ args: process.argv.slice(1).filter((a) => a !== '--background') });
    setTimeout(() => app.exit(0), 200);
    return { ok: true, backupDir };
  } catch (e) {
    log.error(`reset failed: ${e instanceof Error ? e.message : String(e)}`);
    return { ok: false, backupDir: null };
  }
}
