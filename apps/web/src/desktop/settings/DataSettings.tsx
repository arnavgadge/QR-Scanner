import { NavLink, Outlet } from 'react-router-dom';
import { useI18n } from '../../hooks/useI18n';
import { DATA_TABS } from './sections';

const tab = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-touch items-center rounded-md px-3 font-semibold ${
    isActive ? 'bg-action text-on-accent' : 'border border-line hover:bg-action-soft'
  }`;

/** Settings › Data: Excel import / export, find & reprint, scan history, dashboard. */
export default function DataSettings() {
  const { t } = useI18n();
  return (
    <div className="space-y-6">
      <nav aria-label={t('settings.data')} className="flex flex-wrap gap-2">
        {DATA_TABS.map((d) => (
          <NavLink key={d.path} to={`/settings/data/${d.path}`} className={tab}>
            {t(d.label)}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
