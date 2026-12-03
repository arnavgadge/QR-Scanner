import type { MessageKey } from '../../i18n';

/** The Settings sections, in this order. Every one of them needs an administrator's sign-in. */
export const SETTINGS_SECTIONS: { path: string; label: MessageKey }[] = [
  { path: 'companies', label: 'settings.companies' },
  { path: 'labels', label: 'settings.labels' },
  { path: 'stations', label: 'settings.stations' },
  { path: 'data', label: 'settings.data' },
  { path: 'backup', label: 'settings.backup' },
  { path: 'computer', label: 'settings.computer' },
  { path: 'account', label: 'settings.account' },
];

/** Settings › Data tabs. */
export const DATA_TABS: { path: string; label: MessageKey }[] = [
  { path: 'import', label: 'nav.adminImport' },
  { path: 'export', label: 'nav.adminExport' },
  { path: 'find', label: 'nav.findSerial' },
  { path: 'history', label: 'nav.adminHistory' },
  { path: 'dashboard', label: 'nav.adminDashboard' },
];
