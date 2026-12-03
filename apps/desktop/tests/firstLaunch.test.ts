// First launch of the desktop app: default companies (only on a brand-new main computer
// database), the one admin password, and the printer used until one is chosen.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { printerFor } from '../src/main/printer';
import {
  DEFAULT_COMPANIES,
  findAdmin,
  adminForRecovery,
  seedDefaultCompanies,
} from '../src/server/api';
import { hashPassword } from '../src/server/secrets';
import { SqliteStore } from '../src/server/store';

let store: SqliteStore;
const NOW = '2026-12-03T08:00:00.000Z';
const by = { uid: 'x', name: 'X' };

beforeEach(() => {
  store = new SqliteStore(':memory:');
});
afterEach(() => store.close());

const user = async (id: string, role: 'admin' | 'operator', password: string, at = NOW) =>
  store.createUser({
    id,
    email: `${id}@example.test`,
    name: id,
    role,
    passwordHash: await hashPassword(password),
    now: at,
  });

describe('default companies', () => {
  it('a brand-new database gets Dana (barcode) and TML (QR), 70 x 35 mm, marked "please confirm"', async () => {
    expect(await seedDefaultCompanies(store, NOW)).toBe(true);
    expect(await store.listCompanies(false)).toMatchObject([
      {
        id: 'dana',
        name: 'Dana',
        codeType: 'barcode',
        serialFormat: '*',
        active: true,
        labelSize: { widthMm: 70, heightMm: 35 },
      },
      {
        id: 'tml',
        name: 'TML',
        codeType: 'qr',
        serialFormat: '*',
        active: true,
        labelSize: { widthMm: 70, heightMm: 35 },
      },
    ]);
    expect(JSON.parse((await store.getMeta('defaults_unconfirmed'))!)).toEqual(['dana', 'tml']);
    expect(DEFAULT_COMPANIES).toHaveLength(2);
  });

  it('only once', async () => {
    await seedDefaultCompanies(store, NOW);
    expect(await seedDefaultCompanies(store, NOW)).toBe(false);
    expect(await store.countCompanies(false)).toBe(2);
  });

  it('never over existing data: companies, users or serials already there', async () => {
    await store.createCompany(
      {
        id: 'acme',
        name: 'Acme',
        codeType: 'qr',
        serialFormat: 'A###',
        active: true,
        labelSize: null,
      },
      by,
      NOW,
    );
    expect(await seedDefaultCompanies(store, NOW)).toBe(false);
    expect((await store.listCompanies(false)).map((c) => c.id)).toEqual(['acme']);

    const withUser = new SqliteStore(':memory:');
    await withUser.createUser({
      id: 'u',
      email: 'u@x.y',
      name: 'U',
      role: 'admin',
      passwordHash: 'h',
      now: NOW,
    });
    expect(await seedDefaultCompanies(withUser, NOW)).toBe(false);
    expect(await withUser.countCompanies(false)).toBe(0);
    withUser.close();
  });

  it('never on a database that was seeded before (a copy of a main computer, e.g. a backup), even with no companies left', async () => {
    // The main computer's "defaults_seeded" arrives on the backup with the rest of the data.
    await store.setMeta('defaults_seeded', NOW);
    expect(await seedDefaultCompanies(store, NOW)).toBe(false);
    expect(await store.countCompanies(false)).toBe(0);
  });
});

describe('one admin password', () => {
  it('a password alone finds the administrator; operators and switched-off admins never', async () => {
    await user('first', 'admin', 'firstpass1', '2026-01-01T00:00:00.000Z');
    await user('second', 'admin', 'secondpass1', '2026-02-01T00:00:00.000Z');
    await user('op', 'operator', 'operpass1');
    expect((await findAdmin(store, '', 'secondpass1'))?.uid).toBe('second');
    expect((await findAdmin(store, '', 'firstpass1'))?.uid).toBe('first');
    expect(await findAdmin(store, '', 'operpass1')).toBeNull();
    expect(await findAdmin(store, '', 'wrong-pass')).toBeNull();
    // With an email: only that account.
    expect(await findAdmin(store, 'first@example.test', 'secondpass1')).toBeNull();
    await store.updateUserRoleActive('second', { active: false }, by, NOW);
    expect(await findAdmin(store, '', 'secondpass1')).toBeNull();
  });

  it('the recovery code resets the oldest active administrator', async () => {
    await user('newer', 'admin', 'newerpass1', '2026-05-01T00:00:00.000Z');
    await user('older', 'admin', 'olderpass1', '2026-01-01T00:00:00.000Z');
    expect((await adminForRecovery(store, ''))?.uid).toBe('older');
    expect((await adminForRecovery(store, 'newer@example.test'))?.uid).toBe('newer');
  });
});

describe('label printer', () => {
  it("the chosen printer, else Windows' default; nothing when there is no printer", () => {
    expect(printerFor('Zebra ZD421', 3)).toEqual({ deviceName: 'Zebra ZD421' });
    expect(printerFor(null, 2)).toEqual({}); // no deviceName: the system's default printer
    expect(printerFor(null, 0)).toBeNull();
    // A chosen printer that Windows no longer lists is kept (printing then fails visibly).
    expect(printerFor('Old printer', 0)).toEqual({ deviceName: 'Old printer' });
  });
});
