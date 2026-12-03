// "Start over" moves the app's own data into a backup folder; it never deletes it.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// resetComputer.ts imports Electron's `app`; only the pure file move is tested here.
vi.mock('electron', () => ({
  app: { getPath: () => '', relaunch: () => undefined, exit: () => undefined },
}));
const { moveDataAside } = await import('../src/main/resetComputer');

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'vicimus-reset-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('moveDataAside', () => {
  it('moves config.json and server/ into reset-backup-<time>, with their contents', () => {
    writeFileSync(join(dir, 'config.json'), '{"mode":"server"}');
    mkdirSync(join(dir, 'server'));
    writeFileSync(join(dir, 'server', 'serials.db'), 'DB');
    writeFileSync(join(dir, 'Preferences'), 'chromium'); // not the app's data: stays

    const backup = moveDataAside(dir, new Date('2026-11-03T10:20:30.456Z'))!;

    expect(basename(backup)).toBe('reset-backup-2026-11-03T10-20-30-456Z');
    expect(existsSync(join(dir, 'config.json'))).toBe(false);
    expect(existsSync(join(dir, 'server'))).toBe(false);
    expect(readFileSync(join(backup, 'config.json'), 'utf8')).toBe('{"mode":"server"}');
    expect(readFileSync(join(backup, 'server', 'serials.db'), 'utf8')).toBe('DB');
    expect(existsSync(join(dir, 'Preferences'))).toBe(true);
  });

  it('works for a station (no server folder) and for a computer that was never set up', () => {
    writeFileSync(join(dir, 'config.json'), '{"mode":"node"}');
    const backup = moveDataAside(dir, new Date())!;
    expect(existsSync(join(backup, 'config.json'))).toBe(true);
    expect(existsSync(join(backup, 'server'))).toBe(false);

    expect(moveDataAside(dir, new Date())).toBeNull(); // nothing left to move
  });
});
