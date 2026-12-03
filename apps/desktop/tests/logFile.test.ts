import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fileSink, KEEP_FILES, logFiles, redact, teeSink } from '../src/main/logFile';

const tempDir = () => mkdtempSync(join(tmpdir(), 'vicimus-logs-'));

describe('log files', () => {
  it('writes lines with time, level and scope', () => {
    const dir = tempDir();
    const sink = fileSink(dir);
    sink('info', 'server', 'listening on 0.0.0.0:47820');
    sink('error', 'printing', 'printing failed');
    const text = readFileSync(join(dir, 'app.log'), 'utf8');
    expect(text).toMatch(
      /^\d{4}-\d\d-\d\dT[\d:.]+Z INFO \[server\] listening on 0\.0\.0\.0:47820\n/,
    );
    expect(text).toContain('ERROR [printing] printing failed\n');
  });

  it('rotates at the size limit and keeps 5 files at most', () => {
    const dir = tempDir();
    const sink = fileSink(dir, 1000);
    for (let i = 0; i < 200; i++) sink('info', 'test', `line ${i} ${'x'.repeat(60)}`);
    const files = logFiles(dir);
    expect(files).toEqual(['app.log', 'app.1.log', 'app.2.log', 'app.3.log', 'app.4.log']);
    expect(files).toHaveLength(KEEP_FILES);
    for (const f of files) expect(statSync(join(dir, f)).size).toBeLessThanOrEqual(1000);
    // newest in app.log, older ones in app.1.log …
    expect(readFileSync(join(dir, 'app.log'), 'utf8')).toContain('line 199 ');
    expect(readFileSync(join(dir, 'app.1.log'), 'utf8')).not.toContain('line 199 ');
  });

  it('continues an existing app.log after a restart', () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'app.log'), 'earlier\n');
    fileSink(dir)('warn', 'x', 'later');
    expect(readFileSync(join(dir, 'app.log'), 'utf8')).toMatch(/^earlier\n.*WARN \[x\] later\n$/);
  });

  it('never throws, even when the folder cannot be written', () => {
    const dir = tempDir();
    const file = join(dir, 'not-a-folder');
    writeFileSync(file, '');
    const sink = fileSink(join(file, 'logs'));
    expect(() => sink('info', 'x', 'y')).not.toThrow();
  });

  it('tee sends every line to each sink', () => {
    const a: string[] = [];
    const b: string[] = [];
    teeSink(
      (_l, _s, m) => a.push(m),
      (_l, _s, m) => b.push(m),
    )('info', 's', 'hello');
    expect([a, b]).toEqual([['hello'], ['hello']]);
  });
});

describe('redaction (safety net: log calls never include secrets)', () => {
  it('masks secret-looking values and 6-digit codes', () => {
    expect(redact('password=hunter22 ok')).toBe('password=*** ok');
    expect(redact('{"recoveryCode":"ABCD-EFGH"}')).toBe('{"recoveryCode":"***"}');
    expect(redact('token: abc.def')).toBe('token: ***');
    expect(redact('the code is 042913.')).toBe('the code is ******.');
  });

  it('leaves times, ports, versions, IDs and error codes alone', () => {
    const line =
      '2026-12-03T08:42:08.123Z WARN [link] 192.168.1.20:47820 ECONNREFUSED v1.0.0 station 3f9a2b1c 99XYZ12345Q99';
    expect(redact(line)).toBe(line);
  });
});
