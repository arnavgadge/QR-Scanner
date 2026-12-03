// The main computer's own window must always reach its own server (the real Runtime, server mode):
// first start, restart, and an upgrade from an older certificate that Electron's TLS rejected.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generate } from 'selfsigned';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DesktopEvent } from '../../web/src/desktop/bridge';
import { setLogSink, type LogSink } from '../src/log';
import { EMPTY_CONFIG, type RuntimeDeps, type StoredConfig } from '../src/main/configModel';
import { Runtime } from '../src/main/runtime';
import { isUsableAnchor } from '../src/server/certificate';
import { waitFor } from './helpers';

const VERSION = '1.0.0-test';
const ADMIN = { password: 'adminpass1' };
const COMPANY = {
  name: 'Company A',
  codeType: 'barcode' as const,
  serialFormat: '13WAA#########',
  active: true,
};

let dir: string;
let saved: StoredConfig;
let logs: string[];
let restoreSink: LogSink;
const runtimes: Runtime[] = [];

const deps = (): RuntimeDeps => ({
  loadConfig: () => structuredClone(saved),
  saveConfig: (c) => (saved = structuredClone(c)),
  serverDataDir: join(dir, 'server'),
  serverPort: 0,
  protect: (t) => `test:${t}`,
  reveal: (s) => s.replace(/^test:/, ''),
  // A quiet network: these tests never listen to (or find) real computers on the LAN.
  discovery: () => ({ start: () => undefined, refresh: () => undefined, stop: () => undefined }),
  searchMs: 0,
});

function startRuntime() {
  const events: DesktopEvent[] = [];
  const rt = new Runtime(VERSION, (e) => events.push(e), deps());
  runtimes.push(rt);
  const online = () => events.some((e) => e.type === 'connection' && e.state === 'online');
  return { rt, events, online };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'vicimus-runtime-'));
  saved = { ...EMPTY_CONFIG };
  logs = [];
  restoreSink = setLogSink((level, scope, message) => logs.push(`${level} [${scope}] ${message}`));
});
afterEach(async () => {
  for (const rt of runtimes.splice(0)) await rt.stop();
  setLogSink(restoreSink);
  rmSync(dir, { recursive: true, force: true });
});

/** First launch as the main computer, then the admin password from the first "Admin" click. */
async function setUpMain(r: ReturnType<typeof startRuntime>) {
  expect(await r.rt.setupServer()).toEqual({ ok: true, data: null });
  await waitFor(r.online, 10_000, 'own window online');
  const created = await r.rt.call('admin.create', { password: ADMIN.password });
  expect(created).toMatchObject({
    ok: true,
    data: { recoveryCode: expect.stringMatching(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){4}$/) },
  });
}

describe("main computer's own window", () => {
  it('first launch: straight to scanning (no admin, no station setup), default companies ready', async () => {
    const { rt, online } = startRuntime();
    expect(rt.mode).toBeNull();
    expect(await rt.setupServer()).toEqual({ ok: true, data: null });
    await waitFor(online, 10_000, 'own window online');

    // Its own station needs no setup screen.
    expect(await rt.call('hello', {})).toMatchObject({
      ok: true,
      data: { station: { name: 'Main computer', configured: true, isServer: true } },
    });
    // Two default companies, 70 x 35 mm labels, any serial.
    const active = await rt.call('companies.active', {});
    expect(active).toMatchObject({
      ok: true,
      data: [
        { id: 'dana', name: 'Dana', codeType: 'barcode', labelSize: { widthMm: 70, heightMm: 35 } },
        { id: 'tml', name: 'TML', codeType: 'qr', labelSize: { widthMm: 70, heightMm: 35 } },
      ],
    });
    // Scanning works at once, with nobody signed in.
    expect(rt.signedIn()).toBeNull();
    expect(
      await rt.call('serials.register', { serial: 'AB123', companyId: 'dana', source: 'manual' }),
    ).toMatchObject({ ok: true, data: { result: 'new', nodeName: 'Main computer' } });

    // No administrator yet; the scan page needed none.
    expect(await rt.call('admin.status', {})).toEqual({ ok: true, data: { hasAdmin: false } });
  });

  it('settings are unreachable without an admin sign-in (before and after the password exists)', async () => {
    const r = startRuntime();
    expect(await r.rt.setupServer()).toEqual({ ok: true, data: null });
    await waitFor(r.online, 10_000, 'online');
    const settingsOps = [
      ['companies.all', {}],
      ['companies.create', { input: COMPANY }],
      ['companies.defaults', {}],
      ['nodes.list', {}],
      ['settings.get', {}],
      ['pairing.open', {}],
      ['export.data', {}],
    ] as const;
    const refusedAll = async () => {
      for (const [op, input] of settingsOps) {
        expect(await r.rt.call(op, input as never), op).toMatchObject({
          ok: false,
          error: { code: 'session-expired' },
        });
      }
    };
    await refusedAll();
    // Before the password exists, nobody can sign in.
    expect(await r.rt.call('auth.login', { email: '', password: ADMIN.password })).toMatchObject({
      ok: false,
      error: { code: 'invalid-credentials' },
    });
    expect((await r.rt.call('admin.create', { password: ADMIN.password })).ok).toBe(true);
    await refusedAll();
  });

  it('the first Admin click creates the password once (8+ characters); then a password-only sign-in', async () => {
    const r = startRuntime();
    expect(await r.rt.setupServer()).toEqual({ ok: true, data: null });
    await waitFor(r.online, 10_000, 'online');
    expect(await r.rt.call('admin.create', { password: 'short7!' })).toMatchObject({
      ok: false,
      error: { code: 'invalid-data', msg: { key: 'users.passwordTooShort' } },
    });
    const created = await r.rt.call('admin.create', { password: ADMIN.password });
    expect(created).toMatchObject({ ok: true, data: { recoveryCode: expect.any(String) } });
    // Only once.
    expect(await r.rt.call('admin.create', { password: 'another-pass1' })).toMatchObject({
      ok: false,
      error: { code: 'invalid-data', msg: { key: 'setup.adminExists' } },
    });
    expect(await r.rt.call('admin.status', {})).toEqual({ ok: true, data: { hasAdmin: true } });

    expect(await r.rt.call('auth.login', { email: '', password: 'wrong-pass1' })).toMatchObject({
      ok: false,
      error: { code: 'invalid-credentials' },
    });
    expect(await r.rt.call('auth.login', { email: '', password: ADMIN.password })).toMatchObject({
      ok: true,
      data: { session: '', idleMinutes: 15 },
    });
    expect(await r.rt.call('companies.all', {})).toMatchObject({ ok: true });

    // Change password: the current one is required, the new one has 8+ characters.
    expect(
      await r.rt.call('admin.changePassword', {
        currentPassword: 'nope-nope1',
        newPassword: 'newpass123',
      }),
    ).toMatchObject({ ok: false, error: { code: 'invalid-credentials' } });
    expect(
      await r.rt.call('admin.changePassword', {
        currentPassword: ADMIN.password,
        newPassword: 'short',
      }),
    ).toMatchObject({ ok: false, error: { code: 'invalid-data' } });
    expect(
      await r.rt.call('admin.changePassword', {
        currentPassword: ADMIN.password,
        newPassword: 'newpass123',
      }),
    ).toMatchObject({ ok: true });
    await r.rt.call('auth.logout', {});
    expect(await r.rt.call('auth.login', { email: '', password: ADMIN.password })).toMatchObject({
      ok: false,
    });
    expect(await r.rt.call('auth.login', { email: '', password: 'newpass123' })).toMatchObject({
      ok: true,
    });
  });

  it('default companies: "please confirm" until confirmed or edited; created once, never over existing data', async () => {
    const first = startRuntime();
    await setUpMain(first);
    await first.rt.call('auth.login', { email: '', password: ADMIN.password });
    expect(await first.rt.call('companies.defaults', {})).toEqual({
      ok: true,
      data: ['dana', 'tml'],
    });
    expect(await first.rt.call('companies.confirmDefault', { id: 'dana' })).toMatchObject({
      ok: true,
    });
    expect(await first.rt.call('companies.defaults', {})).toEqual({ ok: true, data: ['tml'] });
    // Editing a default company confirms it too.
    expect(
      await first.rt.call('companies.update', {
        id: 'tml',
        input: { name: 'TML Ltd', codeType: 'qr', serialFormat: 'T#####', active: true },
      }),
    ).toMatchObject({ ok: true });
    expect(await first.rt.call('companies.defaults', {})).toEqual({ ok: true, data: [] });
    await first.rt.stop();

    // Restart: nothing is created again.
    const again = startRuntime();
    await again.rt.start();
    await waitFor(again.online, 10_000, 'restart online');
    const names = async (rt: Runtime) =>
      ((await rt.call('companies.active', {})) as { data: { name: string }[] }).data.map(
        (c) => c.name,
      );
    expect(await names(again.rt)).toEqual(['Dana', 'TML Ltd']);
    await again.rt.stop();

    // Set up as the main computer again on the SAME (existing) database: still untouched.
    saved = { ...EMPTY_CONFIG };
    const thirdTime = startRuntime();
    expect(await thirdTime.rt.setupServer()).toEqual({ ok: true, data: null });
    await waitFor(thirdTime.online, 10_000, 'online again');
    expect(await names(thirdTime.rt)).toEqual(['Dana', 'TML Ltd']);
  });

  it('restart: opens straight to scanning; no sign-in is ever asked', async () => {
    const first = startRuntime();
    await setUpMain(first);
    await first.rt.stop();

    const again = startRuntime();
    await again.rt.start();
    await waitFor(again.online, 10_000, 'restart online');
    expect(again.rt.signedIn()).toBeNull();
    expect(await again.rt.call('hello', {})).toMatchObject({
      data: { station: { name: 'Main computer', configured: true } },
    });
    expect(
      await again.rt.call('serials.register', {
        serial: 'CD456',
        companyId: 'tml',
        source: 'manual',
      }),
    ).toMatchObject({
      ok: true,
      data: { result: 'new', nodeName: 'Main computer' },
    });
  });

  it('upgrade from an older certificate that Electron could not verify: replaced, window still connects', async () => {
    const first = startRuntime();
    await setUpMain(first);
    await first.rt.stop();

    // What the previous version wrote: CA:FALSE, no keyCertSign (BoringSSL rejects it as a pin).
    const old = await generate([{ name: 'commonName', value: 'old' }], {
      keySize: 2048,
      algorithm: 'sha256',
    });
    expect(isUsableAnchor(old.cert)).toBe(false);
    writeFileSync(join(dir, 'server', 'server-cert.pem'), old.cert);
    writeFileSync(join(dir, 'server', 'server-key.pem'), old.private);
    saved = { ...saved, station: { ...saved.station!, certPem: old.cert } };

    const again = startRuntime();
    await again.rt.start();
    await waitFor(again.online, 10_000, 'online after certificate replacement');
    expect(isUsableAnchor(saved.station!.certPem)).toBe(true);
    expect(logs.some((l) => l.includes('TLS certificate replaced'))).toBe(true);
    expect(
      await again.rt.call('auth.login', { email: '', password: ADMIN.password }),
    ).toMatchObject({ ok: true });
  });

  it('startup and connection failures are logged with their reason (never silent)', async () => {
    const { rt, online, events } = startRuntime();
    expect(await rt.setupServer()).toEqual({ ok: true, data: null });
    await waitFor(online, 10_000, 'online');
    for (const expected of [
      '[server] database',
      '[server] TLS certificate created, SHA-256',
      '[server] listening on',
      "[link] connecting to this computer's own server",
    ]) {
      expect(
        logs.some((l) => l.includes(expected)),
        expected,
      ).toBe(true);
    }
    // Take the server away under the window: the failure and its reason reach the log.
    await (rt as unknown as { server: { close(): Promise<void> } }).server.close();
    await waitFor(
      () => events.some((e) => e.type === 'connection' && e.state === 'offline'),
      10_000,
      'offline',
    );
    const r = await rt.call('me', {});
    expect(r).toMatchObject({ ok: false, error: { code: 'server-unreachable' } });
    expect(
      logs.some((l) => /warn \[link\] .*(ECONNREFUSED|ECONNRESET|closed|failed)/.test(l)),
    ).toBe(true);
  });
});
