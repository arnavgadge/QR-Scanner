import { useCallback, useEffect } from 'react';
import { useAsyncData } from '../../hooks/useAsyncData';
import { Button } from '../../components/ui/Button';
import { codeTypeKey } from '../../features/companies/codeTypeLabel';
import { useI18n } from '../../hooks/useI18n';
import { isAnySerialFormat } from '../../services/serial/serialFormat';
import { CompaniesPanel } from '../../features/admin';
import type { Company } from '../../types';
import { desktopCall } from '../call';
import PatternsPage from '../pages/PatternsPage';

/**
 * The companies created at first launch (Dana, TML) until an administrator confirms or edits
 * them: name, code type, serial format and label size are only a starting point.
 */
export function DefaultCompaniesNotice() {
  const { t } = useI18n();
  const loader = useCallback(async (): Promise<Company[]> => {
    const [ids, all] = await Promise.all([
      desktopCall('companies.defaults', {}),
      desktopCall('companies.all', {}),
    ]);
    return all.filter((c) => ids.includes(c.id));
  }, []);
  const { state, refresh } = useAsyncData(loader);
  useEffect(() => {
    // Edits made in the list below confirm a company too: look again now and then.
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 5_000);
    return () => {
      window.removeEventListener('focus', refresh);
      window.clearInterval(timer);
    };
  }, [refresh]);
  const pending = state.status === 'ready' ? state.data : [];
  if (pending.length === 0) return null;
  return (
    <section
      aria-labelledby="defaults-title"
      className="mb-6 space-y-3 rounded-lg border-2 border-warn bg-warn-soft p-4"
      data-testid="default-companies"
    >
      <h2 id="defaults-title" className="text-lg font-bold">
        {t('defaults.title')}
      </h2>
      <ul className="space-y-2">
        {pending.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3">
            <span className="rounded-full bg-warn px-2 py-0.5 text-xs font-bold text-on-accent">
              {t('defaults.badge')}
            </span>
            <span className="font-semibold">{c.name}</span>
            <span className="text-ink-muted">
              {c.codeType ? t(codeTypeKey(c.codeType)) : '—'}
              {' · '}
              {c.labelSize ? `${c.labelSize.widthMm} × ${c.labelSize.heightMm} mm` : '70 × 35 mm'}
              {' · '}
              {isAnySerialFormat(c.serialFormat) ? t('defaults.anySerial') : c.serialFormat}
            </span>
            <Button
              variant="secondary"
              data-testid={`confirm-default-${c.id}`}
              onClick={() =>
                void desktopCall('companies.confirmDefault', { id: c.id }).then(refresh)
              }
            >
              {t('defaults.confirm')}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Settings › Companies: add / edit companies, the defaults to confirm, serial patterns. */
export default function CompaniesSettings() {
  const { t } = useI18n();
  return (
    <div className="space-y-10">
      <section aria-labelledby="page-title" className="space-y-4">
        <h1 id="page-title" className="text-2xl font-bold sm:text-3xl">
          {t('settings.companies')}
        </h1>
        <DefaultCompaniesNotice />
        <CompaniesPanel />
      </section>
      <PatternsPage />
    </div>
  );
}
