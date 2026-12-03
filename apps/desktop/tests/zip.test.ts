import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { PairedNode } from '../../web/src/desktop/protocol';
import { diagnosticsEntries, diagnosticsFileName, diagnosticsZip } from '../src/main/diagnostics';
import { zip } from '../src/main/zip';

/** Reads a zip through its central directory, checking each entry's CRC and sizes. */
function unzip(buf: Buffer): Map<string, Buffer> {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  expect(end).toBeGreaterThan(-1);
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    const crc = buf.readUInt32LE(p + 16);
    const packedSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    expect(buf.readUInt32LE(local)).toBe(0x04034b50);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = inflateRawSync(buf.subarray(start, start + packedSize));
    expect(data.length).toBe(size);
    expect(crc32(data)).toBe(crc);
    out.set(name, data);
    p += 46 + nameLen;
  }
  return out;
}

describe('zip writer', () => {
  it('round-trips text and binary entries, including empty and UTF-8 names', () => {
    const binary = Buffer.from(Array.from({ length: 5000 }, (_, i) => (i * 7) % 256));
    const files = unzip(
      zip([
        { name: 'info.json', data: '{"a":1}\n' },
        { name: 'logs/app.log', data: 'line\n'.repeat(1000) },
        { name: 'empty.txt', data: '' },
        { name: 'स्टेशन.txt', data: 'नमस्ते' },
        { name: 'bin.dat', data: binary },
      ]),
    );
    expect([...files.keys()]).toEqual([
      'info.json',
      'logs/app.log',
      'empty.txt',
      'स्टेशन.txt',
      'bin.dat',
    ]);
    expect(files.get('logs/app.log')!.toString()).toBe('line\n'.repeat(1000));
    expect(files.get('empty.txt')!.length).toBe(0);
    expect(files.get('स्टेशन.txt')!.toString()).toBe('नमस्ते');
    expect(files.get('bin.dat')!.equals(binary)).toBe(true);
  });
});

describe('diagnostics zip', () => {
  const node: PairedNode = {
    id: '3f9a2b1c-0000-4000-8000-000000000000',
    name: 'Station 2',
    pairedAt: '2026-12-01T10:00:00.000Z',
    lastSeen: '2026-12-03T08:00:00.000Z',
    appVersion: '1.0.0',
    isServer: false,
    operatorName: 'Ravi',
    configured: true,
  };

  it('holds the logs, info, stations and counts, and nothing else', () => {
    const logsDir = mkdtempSync(join(tmpdir(), 'vicimus-diag-'));
    writeFileSync(join(logsDir, 'app.log'), 'newest\n');
    writeFileSync(join(logsDir, 'app.1.log'), 'older\n');
    writeFileSync(join(logsDir, 'unrelated.txt'), 'not a log');
    mkdirSync(join(logsDir, 'camera-debug'));
    const files = unzip(
      diagnosticsZip({
        logsDir,
        info: { appVersion: '1.0.0', mode: 'server' },
        stations: [node],
        counts: { serials: 12, users: 1 },
      }),
    );
    expect([...files.keys()].sort()).toEqual(
      ['counts.json', 'info.json', 'logs/app.1.log', 'logs/app.log', 'stations.json'].sort(),
    );
    expect(JSON.parse(files.get('counts.json')!.toString())).toEqual({ serials: 12, users: 1 });
    const stations = JSON.parse(files.get('stations.json')!.toString());
    expect(stations).toEqual([
      {
        id: '3f9a2b1c',
        name: 'Station 2',
        appVersion: '1.0.0',
        isMainComputer: false,
        configured: true,
        pairedAt: node.pairedAt,
        lastSeen: node.lastSeen,
      },
    ]);
    expect(files.get('stations.json')!.toString()).not.toContain('Ravi');
  });

  it("adds the installer's log when there is one", () => {
    const dir = mkdtempSync(join(tmpdir(), 'vicimus-diag-'));
    const installerLog = join(dir, 'installer.log');
    const input = { logsDir: dir, info: {}, stations: [], counts: {} };
    expect(diagnosticsEntries({ ...input, installerLog }).map((e) => e.name)).not.toContain(
      'installer.log',
    );
    writeFileSync(installerLog, 'Visual C++ runtime: installed (exit code 0)\r\n');
    const files = unzip(diagnosticsZip({ ...input, installerLog }));
    expect(files.get('installer.log')!.toString()).toContain('exit code 0');
  });

  it('records why stations or counts are missing instead of failing', () => {
    const entries = diagnosticsEntries({
      logsDir: mkdtempSync(join(tmpdir(), 'vicimus-diag-')),
      info: {},
      stations: { error: 'server-unreachable: offline' },
      counts: { error: 'server-unreachable: offline' },
    });
    expect(entries.map((e) => e.name)).toEqual(['info.json', 'stations.json', 'counts.json']);
    expect(String(entries[1]!.data)).toContain('server-unreachable');
  });

  it('names the file after the computer and the time, safely', () => {
    expect(diagnosticsFileName('OFFICE PC/1', new Date(2026, 11, 3, 8, 42, 5))).toBe(
      'VICIMUS-diagnostics-OFFICE_PC_1-2026-12-03-084205.zip',
    );
  });
});
