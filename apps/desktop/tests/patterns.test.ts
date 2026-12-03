// Serial patterns: for a company without a strict format, a serial's shape (digits and letters by
// position) must be one of the company's approved patterns, or the operator must confirm it; a
// confirmed new shape waits for an administrator to approve or reject it.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '../../web/src/services/errors';
import { OP_ACCESS } from '../../web/src/desktop/protocol';
import { serialShape, shapeRuns } from '../../web/src/services/serial/serialShape';
import { REPLICATED_TABLES, SqliteStore } from '../src/server/store';
import {
  linkTo,
  pairStation,
  seed,
  setupStation,
  startTestServer,
  waitFor,
  type TestLink,
  type TestServer,
} from './helpers';

let t: TestServer;
let admin: TestLink;
let st: TestLink;
let adminSession: string;
let freeId: string; // a company with no strict serial format

beforeEach(async () => {
  t = await startTestServer();
  const creds = await t.server.createServerStation();
  admin = linkTo(t.server, {
    serverId: t.server.serverId,
    nodeId: creds.nodeId,
    nodeToken: creds.nodeToken,
    certPem: t.server.certPem,
  });
  ({ adminSession } = await seed(t.server, admin.link));
  freeId = await admin.link.call(
    'companies.create',
    { input: { name: 'Free Co', codeType: 'barcode', serialFormat: '*', active: true } },
    adminSession,
  );
  st = linkTo(t.server, await pairStation(t.server, ''));
  await setupStation(st.link, 'Station A', 'Ravi');
  await waitFor(() => st.link.state === 'online' && admin.link.state === 'online');
});
afterEach(async () => {
  admin?.link.close();
  st?.link.close();
  await t.cleanup();
});

const reg = (serial: string, confirmPattern = false, companyId = freeId) =>
  st.link.call('serials.register', {
    serial,
    companyId,
    source: 'manual',
    ...(confirmPattern ? { confirmPattern: true } : {}),
  });
const patterns = () => admin.link.call('patterns.list', {}, adminSession);

describe('serial shape', () => {
  it('describes digits, letters and other characters by position', () => {
    expect(serialShape('10WAG18718J25')).toBe('##@@@#####@##');
    expect(serialShape('08WAR21218J26')).toBe('##@@@#####@##');
    expect(serialShape('AB-12')).toBe('@@-##');
    expect(shapeRuns('##@@@#####@##').map((r) => `${r.kind}${r.count}`)).toEqual([
      'digit2',
      'letter3',
      'digit5',
      'letter1',
      'digit2',
    ]);
  });
});

describe('patterns on registration', () => {
  it("makes a company's first serial its baseline pattern, without asking", async () => {
    const r = await reg('10WAG18718J25');
    expect(r.result).toBe('new');
    expect(await patterns()).toMatchObject([
      { shape: '##@@@#####@##', status: 'approved', example: '10WAG18718J25', seenCount: 1 },
    ]);
  });

  it('accepts any serial of an approved shape, whatever its prefix', async () => {
    await reg('10WAG18718J25');
    expect((await reg('08WAR21218J26')).result).toBe('new');
    expect((await reg('12WAS16218J26')).result).toBe('new');
    const [p] = await patterns();
    expect(p).toMatchObject({ status: 'approved', seenCount: 3 });
  });

  it('asks before registering an unknown shape, and writes nothing', async () => {
    await reg('10WAG18718J25');
    const r = await reg('10WAG1871');
    expect(r).toMatchObject({
      result: 'unknown-pattern',
      serial: '10WAG1871',
      shape: '##@@@####',
      pending: false,
      known: [{ shape: '##@@@#####@##', example: '10WAG18718J25' }],
    });
    expect(await st.link.call('scans.recent', { count: 10 })).toHaveLength(1);
    expect(await patterns()).toHaveLength(1);
  });

  it('registers a confirmed unknown shape and keeps it pending for an administrator', async () => {
    await reg('10WAG18718J25');
    expect((await reg('10WAG1871', true)).result).toBe('new');
    const list = await patterns();
    expect(list.map((p) => [p.shape, p.status])).toEqual([
      ['##@@@####', 'pending'],
      ['##@@@#####@##', 'approved'],
    ]);
  });

  it('keeps asking about a pending shape until an administrator approves it', async () => {
    await reg('10WAG18718J25');
    await reg('10WAG1871', true);
    const again = await reg('10WAG1872');
    expect(again).toMatchObject({ result: 'unknown-pattern', pending: true });

    const pending = (await patterns()).find((p) => p.status === 'pending')!;
    await admin.link.call('patterns.decide', { id: pending.id, status: 'approved' }, adminSession);
    expect((await reg('10WAG1872')).result).toBe('new');
    const after = (await patterns()).find((p) => p.id === pending.id)!;
    expect(after).toMatchObject({ status: 'approved', decidedByName: 'Ada Admin', seenCount: 2 });
  });

  it('refuses a rejected shape, even when confirmed', async () => {
    await reg('10WAG18718J25');
    await reg('10WAG1871', true);
    const pending = (await patterns()).find((p) => p.status === 'pending')!;
    await admin.link.call('patterns.decide', { id: pending.id, status: 'rejected' }, adminSession);
    for (const confirm of [false, true]) {
      const r = await reg('10WAG1872', confirm);
      expect(r).toMatchObject({ result: 'invalid', reason: 'pattern' });
    }
    expect(await st.link.call('scans.recent', { count: 10 })).toHaveLength(2);
  });

  it('reports a duplicate as a duplicate, not as an unknown pattern', async () => {
    await reg('10WAG18718J25');
    await reg('AB-12', true);
    const dup = await reg('AB-12'); // not confirmed this time
    expect(dup.result).toBe('duplicate');
  });

  it('does not touch companies with a strict serial format', async () => {
    const r = await reg('13WAA123456789', false, 'company-a');
    expect(r.result).toBe('new');
    expect((await reg('13WAA12345', false, 'company-a')).result).toBe('invalid');
    expect((await patterns()).filter((p) => p.companyId === 'company-a')).toEqual([]);
  });

  it('keeps each company separate', async () => {
    const other = await admin.link.call(
      'companies.create',
      { input: { name: 'Other Co', codeType: 'qr', serialFormat: '*', active: true } },
      adminSession,
    );
    await reg('10WAG18718J25');
    // The other company has no patterns yet, so its first serial is its own baseline.
    expect((await reg('AB-12', false, other)).result).toBe('new');
    expect((await reg('CD-34', false, other)).result).toBe('new');
    // Free Co's shape is unknown to Other Co, so it is asked about there.
    expect((await reg('10WAG18719J25', false, other)).result).toBe('unknown-pattern');
    const byCompany = (await patterns()).map((p) => [p.companyName, p.shape]);
    expect(byCompany).toContainEqual(['Free Co', '##@@@#####@##']);
    expect(byCompany).toContainEqual(['Other Co', '@@-##']);
  });
});

describe('administration', () => {
  it('is admin only', async () => {
    expect(OP_ACCESS['patterns.list']).toBe('admin');
    expect(OP_ACCESS['patterns.decide']).toBe('admin');
    await expect(st.link.call('patterns.list', {})).rejects.toBeInstanceOf(AppError);
    await expect(
      st.link.call('patterns.decide', { id: 1, status: 'approved' }),
    ).rejects.toBeInstanceOf(AppError);
  });

  it('says so when the pattern does not exist', async () => {
    await expect(
      admin.link.call('patterns.decide', { id: 999, status: 'approved' }, adminSession),
    ).rejects.toMatchObject({ code: 'not-found' });
  });

  it('is copied to the backup computer', () => {
    expect(REPLICATED_TABLES).toContain('serial_patterns');
  });
});

describe('Excel import', () => {
  it('counts imported serials as approved patterns', async () => {
    const store = new SqliteStore(':memory:');
    const actor = { uid: 'u1', name: 'Ada' };
    const station = { id: 'n1', name: 'Main' };
    await store.importSerials(
      [
        { serial: '10WAG18718J25', partNo: '', companyId: 'c1', companyName: 'C1' },
        { serial: '08WAR21218J26', partNo: '', companyId: 'c1', companyName: 'C1' },
      ],
      actor,
      station,
      '2026-10-10T08:00:00.000Z',
    );
    expect(await store.listPatterns()).toMatchObject([
      { shape: '##@@@#####@##', status: 'approved', seenCount: 2 },
    ]);
    store.close();
  });
});
