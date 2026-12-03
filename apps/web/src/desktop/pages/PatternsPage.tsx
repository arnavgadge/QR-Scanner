import { useCallback, useState } from 'react';
import { ErrorNotice } from '../../components/common/ErrorNotice';
import { LoadingState } from '../../components/common/LoadingState';
import { Button } from '../../components/ui/Button';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useI18n } from '../../hooks/useI18n';
import type { MessageKey } from '../../i18n';
import { desktopCall } from '../call';
import type { PatternStatus, SerialPattern } from '../protocol';

const STATUS_LABEL: Record<PatternStatus, MessageKey> = {
  approved: 'patterns.statusApproved',
  pending: 'patterns.statusPending',
  rejected: 'patterns.statusRejected',
};

const STATUS_STYLE: Record<PatternStatus, string> = {
  approved: 'bg-success-soft text-success',
  pending: 'bg-warn-soft text-warn',
  rejected: 'bg-danger-soft text-danger',
};

/** Admin: the serial patterns seen per company. New ones wait here until approved or rejected. */
export default function PatternsPage() {
  const { t } = useI18n();
  const loader = useCallback(() => desktopCall('patterns.list', {}), []);
  const patterns = useAsyncData(loader, 'patterns.loadFailed');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  const decide = async (p: SerialPattern, status: 'approved' | 'rejected') => {
    setBusyId(p.id);
    setFailed(false);
    try {
      await desktopCall('patterns.decide', { id: p.id, status });
      patterns.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-labelledby="page-title" className="space-y-6">
      <div>
        <h1 id="page-title" className="text-2xl font-bold sm:text-3xl">
          {t('patterns.title')}
        </h1>
        <p className="mt-2 max-w-3xl text-ink-muted">{t('patterns.intro')}</p>
        <p className="mt-1 font-mono text-sm text-ink-muted">{t('patterns.legend')}</p>
      </div>

      {failed && (
        <p role="alert" className="font-semibold text-danger">
          {t('patterns.saveFailed')}
        </p>
      )}

      {patterns.state.status === 'loading' && <LoadingState />}
      {patterns.state.status === 'error' && (
        <ErrorNotice message={patterns.state.message} onRetry={patterns.reload} />
      )}
      {patterns.state.status === 'ready' &&
        (patterns.state.data.length === 0 ? (
          <p className="text-ink-muted">{t('patterns.empty')}</p>
        ) : (
          <ul className="space-y-3">
            {patterns.state.data.map((p) => (
              <li
                key={p.id}
                className="grid gap-3 rounded-lg border border-line p-4 md:grid-cols-[1fr_auto] md:items-center"
              >
                <div className="space-y-1">
                  <p className="text-sm text-ink-muted">
                    {t('patterns.company')}: <span className="font-semibold">{p.companyName}</span>
                  </p>
                  <p className="font-mono text-xl font-bold break-all">{p.shape}</p>
                  <p className="text-sm">
                    {t('patterns.example')}:{' '}
                    <span className="font-mono font-semibold">{p.example}</span>
                    <span className="mx-2 text-ink-muted">·</span>
                    {t('patterns.usedCount', { count: p.seenCount })}
                  </p>
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span
                      className={`rounded-full px-3 py-0.5 text-sm font-semibold ${STATUS_STYLE[p.status]}`}
                    >
                      {t(STATUS_LABEL[p.status])}
                    </span>
                    {p.status !== 'pending' && (
                      <span className="text-ink-muted">
                        {p.decidedByName
                          ? t('patterns.decidedBy', { name: p.decidedByName })
                          : t('patterns.auto')}
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex gap-2">
                  {p.status !== 'approved' && (
                    <Button
                      onClick={() => void decide(p, 'approved')}
                      disabled={busyId !== null}
                      className="min-h-12"
                    >
                      {t('patterns.approve')}
                    </Button>
                  )}
                  {p.status !== 'rejected' && (
                    <Button
                      variant="secondary"
                      onClick={() => void decide(p, 'rejected')}
                      disabled={busyId !== null}
                      className="min-h-12"
                    >
                      {t('patterns.reject')}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}
