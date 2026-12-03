import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { ConnectionBanner } from '../components/common/ConnectionBanner';
import { Button } from '../components/ui/Button';
import { DisplayControls } from '../features/preferences';
import { recordedBy } from '../features/stations/recordedBy';
import { useAuth } from '../hooks/useAuth';
import { useConnection } from '../hooks/useConnection';
import { useI18n } from '../hooks/useI18n';
import type { MessageKey } from '../i18n';
import { desktopBridge } from './bridge';
import { useStationProfile } from './useStationProfile';

const CONNECTION: Record<string, MessageKey> = {
  online: 'status.online',
  connecting: 'status.connecting',
  offline: 'status.offline',
  'update-required': 'status.updateRequired',
  revoked: 'status.revoked',
};

/** Connection to the main computer, as a small pill in the navbar. */
export function ConnectionPill() {
  const { t } = useI18n();
  const state = useConnection();
  const ok = state === 'online';
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ${
        ok ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'
      }`}
      data-testid="connection-pill"
      data-state={state}
    >
      <span
        aria-hidden="true"
        className={`size-2 rounded-full ${ok ? 'bg-success' : 'bg-danger'}`}
      />
      {t(CONNECTION[state] ?? 'status.connecting')}
    </span>
  );
}

/**
 * The desktop navbar: app name (and this station), connection, language, and ONE way into the
 * admin side ("Admin"; "Settings" and "Logout" while an administrator is signed in).
 */
export function DesktopNavbar() {
  const { t } = useI18n();
  const auth = useAuth();
  const navigate = useNavigate();
  const { profile } = useStationProfile(true);
  const signedIn = auth.status === 'ready' && auth.user.role === 'admin';
  const button =
    'inline-flex min-h-touch items-center rounded-md px-4 font-semibold border border-line hover:bg-action-soft';
  return (
    <header className="border-b border-line bg-surface">
      <nav
        aria-label={t('nav.main')}
        className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2"
        data-testid="desktop-navbar"
      >
        <NavLink to="/" className="font-bold whitespace-nowrap">
          {t('app.brand')}
          {profile && (
            <span className="ml-2 font-semibold text-ink-muted" data-testid="station-identity">
              · {recordedBy(t, profile.name, profile.operatorName)}
            </span>
          )}
        </NavLink>
        <ConnectionPill />
        <div className="ml-auto flex items-center gap-3">
          <DisplayControls />
          {signedIn ? (
            <>
              <NavLink to="/settings" className={button} data-testid="nav-settings">
                {t('nav.settings')}
              </NavLink>
              <Button
                variant="secondary"
                data-testid="nav-logout"
                onClick={() => void auth.signOut().finally(() => navigate('/', { replace: true }))}
              >
                {t('nav.logout')}
              </Button>
            </>
          ) : (
            <NavLink to="/admin" className={button} data-testid="nav-admin">
              {t('nav.admin')}
            </NavLink>
          )}
        </div>
      </nav>
    </header>
  );
}

/** A removed station: it can pair again (an administrator gives a new code). */
function PairAgain() {
  const { t } = useI18n();
  const state = useConnection();
  if (state !== 'revoked') return null;
  return (
    <div className="mx-auto max-w-5xl px-4 pt-4">
      <Button
        onClick={() =>
          void desktopBridge()
            ?.resetPairing()
            .then(() => window.location.reload())
        }
        className="min-h-14 text-lg"
      >
        {t('settings.repair')}
      </Button>
    </div>
  );
}

/** The scan page's frame: navbar, connection state, nothing else. */
export default function HomeLayout() {
  return (
    <div className="min-h-screen">
      <DesktopNavbar />
      <ConnectionBanner />
      <PairAgain />
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
