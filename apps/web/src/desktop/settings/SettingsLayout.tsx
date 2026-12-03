import { useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { ConnectionBanner } from '../../components/common/ConnectionBanner';
import { useCompanies } from '../../hooks/useCompanies';
import { useI18n } from '../../hooks/useI18n';
import AppVersionFooter from '../AppVersionFooter';
import ClusterBanner from '../ClusterBanner';
import { DesktopNavbar } from '../HomeLayout';
import NetworkBanner from '../NetworkBanner';
import { SETTINGS_SECTIONS } from './sections';

const link = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-touch items-center rounded-md px-3 font-semibold ${
    isActive ? 'bg-action text-on-accent' : 'text-ink hover:bg-action-soft'
  }`;

/** Admin › Settings: the navbar, a sidebar of sections, and the admin-only notices. */
export default function SettingsLayout() {
  const { t } = useI18n();
  // The scan page's companies are loaded once: after Settings (companies confirmed, edited or
  // added), load them again so the scan page shows the changes at once.
  const { reload } = useCompanies();
  useEffect(() => () => reload(), [reload]);
  return (
    <div className="min-h-screen">
      <DesktopNavbar />
      <ConnectionBanner />
      <div className="mx-auto max-w-6xl px-4 py-6 lg:flex lg:gap-8">
        <nav aria-label={t('nav.settings')} className="mb-6 lg:mb-0 lg:w-56 lg:shrink-0">
          <ul className="flex flex-wrap gap-1 lg:flex-col" data-testid="settings-sections">
            {SETTINGS_SECTIONS.map((s) => (
              <li key={s.path}>
                <NavLink to={`/settings/${s.path}`} className={link}>
                  {t(s.label)}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <main className="min-w-0 flex-1">
          <NetworkBanner />
          <ClusterBanner />
          <Outlet />
          <AppVersionFooter />
        </main>
      </div>
    </div>
  );
}
