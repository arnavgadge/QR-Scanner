// Desktop app: opens straight on the scan page (no sign-in, no setup wizard after first launch);
// "Admin" leads to the admin password (created on the first click) and then Settings.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { desktopRoutes } from '../src/app/routes';
import { adminEntryState } from '../src/desktop/adminEntryState';
import { gateScreen } from '../src/desktop/gateScreen';
import type { AuthContextValue } from '../src/features/auth/AuthContext';
import { RequireAdmin } from '../src/features/auth/guards';
import {
  LAST_COMPANY_KEY,
  pickCompany,
  readLastCompany,
  rememberCompany,
} from '../src/features/companies/lastCompany';
import type { Company, User } from '../src/types';

describe('first launch and every launch after', () => {
  it('only an unset computer shows the "main computer or station" choice', () => {
    expect(gateScreen(null, null)).toBe('loading');
    expect(gateScreen({ mode: null, role: null }, null)).toBe('setup');
  });

  it('the main computer opens straight on the app (never the station setup)', () => {
    expect(gateScreen({ mode: 'server', role: 'main' }, { configured: true })).toBe('app');
    // Even an older main computer whose own station was never named.
    expect(gateScreen({ mode: 'server', role: 'main' }, { configured: false })).toBe('app');
  });

  it('a station: its name once right after pairing, then always the app', () => {
    expect(gateScreen({ mode: 'node', role: 'station' }, { configured: false })).toBe(
      'station-setup',
    );
    expect(gateScreen({ mode: 'node', role: 'station' }, { configured: true })).toBe('app');
    // Main computer not reachable yet (profile unknown): the app, whose banner explains.
    expect(gateScreen({ mode: 'node', role: 'station' }, null)).toBe('app');
    expect(gateScreen({ mode: 'server', role: 'retired' }, null)).toBe('retired');
  });
});

describe('the Admin button', () => {
  it('first click on the main computer creates the admin password; on a station it says where', () => {
    const base = { auth: 'signed-out' as const, isMainComputer: true };
    expect(adminEntryState({ ...base, hasAdmin: false })).toBe('create');
    expect(adminEntryState({ ...base, hasAdmin: false, isMainComputer: false })).toBe(
      'create-on-main',
    );
  });

  it('afterwards a normal sign-in; signed in goes to Settings', () => {
    expect(adminEntryState({ auth: 'signed-out', hasAdmin: true, isMainComputer: true })).toBe(
      'login',
    );
    // Main computer unreachable (cannot ask): the sign-in, with what is still possible.
    expect(adminEntryState({ auth: 'signed-out', hasAdmin: null, isMainComputer: false })).toBe(
      'login',
    );
    expect(adminEntryState({ auth: 'signed-in', hasAdmin: true, isMainComputer: false })).toBe(
      'settings',
    );
    expect(adminEntryState({ auth: 'loading', hasAdmin: true, isMainComputer: true })).toBe(
      'loading',
    );
    expect(adminEntryState({ auth: 'signed-out', hasAdmin: undefined, isMainComputer: true })).toBe(
      'loading',
    );
  });
});

/** Every route of the desktop app with its path and whether RequireAdmin is above it. */
function flatten(
  routes: ReturnType<typeof desktopRoutes>,
  guarded = false,
  parent = '',
): { path: string; guarded: boolean }[] {
  return routes.flatMap((r) => {
    const isGuard =
      !!r.element &&
      typeof r.element === 'object' &&
      'type' in r.element &&
      r.element.type === RequireAdmin;
    const here = guarded || isGuard;
    const path = r.path
      ? r.path.startsWith('/') || r.path === '*'
        ? r.path
        : `${parent}/${r.path}`
      : parent;
    const self =
      r.path || r.index ? [{ path: r.index ? `${parent} (index)` : path, guarded: here }] : [];
    return [...self, ...flatten(r.children ?? [], here, path)];
  });
}

describe('desktop routes', () => {
  const routes = flatten(desktopRoutes());

  it('Settings (companies, labels, printer, stations, data…) is only reachable through the admin guard', () => {
    const settings = routes.filter((r) => r.path.startsWith('/settings'));
    expect(settings.map((r) => r.path)).toEqual(
      expect.arrayContaining([
        '/settings/companies',
        '/settings/labels',
        '/settings/stations',
        '/settings/data/import',
        '/settings/data/find',
        '/settings/backup',
        '/settings/computer',
        '/settings/account',
      ]),
    );
    for (const r of settings) expect(r.guarded, r.path).toBe(true);
  });

  it('the scan page is home and needs no sign-in; no other operator pages', () => {
    expect(routes.find((r) => r.path === '/')).toEqual({ path: '/', guarded: false });
    const open = routes.filter((r) => !r.guarded).map((r) => r.path);
    expect(open.sort()).toEqual(['*', '/', '/admin', '/promote', '/recover'].sort());
  });
});

describe('the company last used on this computer', () => {
  const companies = [{ id: 'dana' }, { id: 'tml' }];
  it('keeps the current one, else the remembered one, else the first', () => {
    expect(pickCompany(companies, 'tml', 'dana')).toBe('tml');
    expect(pickCompany(companies, '', 'tml')).toBe('tml');
    expect(pickCompany(companies, '', 'gone')).toBe('dana');
    expect(pickCompany([], '', 'tml')).toBe('');
  });
  it('is stored on this computer', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    rememberCompany('tml', store);
    expect(data.get(LAST_COMPANY_KEY)).toBe('tml');
    expect(readLastCompany(store)).toBe('tml');
    expect(readLastCompany(null)).toBeNull();
  });
});

// ---- static renders (desktop mode) ----

const admin: User = {
  uid: 'a',
  name: 'Administrator',
  email: 'admin@main-computer.local',
  role: 'admin',
  active: true,
  createdAt: null,
  updatedByName: '',
  updatedAt: null,
  preferences: {},
};
const authValue = (state: 'signed-out' | 'signed-in'): AuthContextValue =>
  ({
    ...(state === 'signed-in' ? { status: 'ready', user: admin } : { status: 'unauthenticated' }),
    signIn: async () => undefined,
    signOut: async () => undefined,
    retry: () => undefined,
  }) as unknown as AuthContextValue;
const prefs = {
  language: 'en' as const,
  theme: 'light' as const,
  setLanguage: () => undefined,
  setTheme: () => undefined,
  bindAccount: () => undefined,
};
/** Renders with the providers from the SAME module instances as the component (after resetModules). */
async function wrap(el: () => Promise<ReactNode>, auth: AuthContextValue) {
  const { I18nContext: I18n, makeI18n: i18n } = await import('../src/i18n');
  const { PreferencesContext: Prefs } =
    await import('../src/features/preferences/PreferencesContext');
  const { AuthContext: Auth } = await import('../src/features/auth/AuthContext');
  const node = await el();
  return renderToStaticMarkup(
    <I18n value={i18n('en')}>
      <Prefs value={prefs}>
        <Auth value={auth}>
          <MemoryRouter>{node}</MemoryRouter>
        </Auth>
      </Prefs>
    </I18n>,
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('desktop navbar', () => {
  it('signed out: app name, connection, language and ONE "Admin" button (no settings links)', async () => {
    const html = await wrap(async () => {
      const { DesktopNavbar } = await import('../src/desktop/HomeLayout');
      return <DesktopNavbar />;
    }, authValue('signed-out'));
    expect(html).toContain('data-testid="desktop-navbar"');
    expect(html).toContain('data-testid="connection-pill"');
    expect(html).toContain('data-testid="nav-admin"');
    expect(html).not.toContain('nav-settings');
    expect(html).not.toContain('nav-logout');
    expect(html).not.toMatch(/href="[^"]*(settings|station|history|companies|printer)/);
  });

  it('signed in: Settings and Logout instead of Admin', async () => {
    const html = await wrap(async () => {
      const { DesktopNavbar } = await import('../src/desktop/HomeLayout');
      return <DesktopNavbar />;
    }, authValue('signed-in'));
    expect(html).toContain('data-testid="nav-settings"');
    expect(html).toContain('data-testid="nav-logout"');
    expect(html).not.toContain('data-testid="nav-admin"');
  });
});

describe('desktop scan page', () => {
  const company = (id: string, name: string, codeType: 'barcode' | 'qr'): Company => ({
    id,
    name,
    codeType,
    serialFormat: '*',
    active: true,
    createdAt: null,
    updatedAt: null,
    updatedByName: '',
  });

  async function renderScan(companies: Company[]) {
    vi.stubEnv('MODE', 'desktop');
    vi.resetModules();
    return wrap(async () => {
      const { ScanWorkflow } = await import('../src/features/operator/ScanWorkflow');
      const { CompaniesContext } = await import('../src/features/companies/CompaniesContext');
      return (
        <CompaniesContext
          value={{
            status: 'ready',
            companies,
            selectedId: companies[0]!.id,
            selected: companies[0],
            select: () => undefined,
            reload: () => undefined,
          }}
        >
          <ScanWorkflow onVerified={() => undefined} />
        </CompaniesContext>
      );
    }, authValue('signed-out'));
  }

  it('one company: no picker, no company card, a badge with the company and its code type', async () => {
    const html = await renderScan([company('dana', 'Dana', 'barcode')]);
    expect(html).not.toContain('id="company"');
    expect(html).toContain('data-testid="company-badge"');
    expect(html).toMatch(/Dana[^<]*<span[^>]*>·<\/span>\s*Barcode/);
    expect(html).not.toContain('label output');
    // No "upload a photo" mode on the desktop app.
    expect(html).not.toContain('upload-input');
  });

  it('two companies: the picker as well as the badge', async () => {
    const html = await renderScan([
      company('dana', 'Dana', 'barcode'),
      company('tml', 'TML', 'qr'),
    ]);
    expect(html).toContain('id="company"');
    expect(html).toContain('data-testid="company-badge"');
  });
});
