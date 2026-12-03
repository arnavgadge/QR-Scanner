import type { Ref } from 'react';
import { Button } from '../../components/ui/Button';
import { useI18n } from '../../hooks/useI18n';
import type { UnknownPatternResult } from '../../services/serial';

interface Props {
  pattern: UnknownPatternResult;
  companyName: string;
  busy: boolean;
  confirmRef?: Ref<HTMLButtonElement>;
  onConfirm: () => void;
  onBack: () => void;
}

/**
 * Desktop: the serial's pattern (digits and letters by position) is not one this company uses.
 * Nothing has been registered; the operator decides whether the serial is really right.
 */
export function PatternConfirm({
  pattern,
  companyName,
  busy,
  confirmRef,
  onConfirm,
  onBack,
}: Props) {
  const { t } = useI18n();
  return (
    <section
      role="alert"
      aria-labelledby="pattern-title"
      className="space-y-4 rounded-lg border-2 border-warn bg-warn-soft p-5"
    >
      <h2 id="pattern-title" className="text-2xl font-extrabold text-warn">
        {t('pattern.title')}
      </h2>
      <p className="text-lg">
        {t('pattern.body', { serial: pattern.serial, company: companyName })}
      </p>
      <p className="font-mono text-2xl font-bold break-all">{pattern.serial}</p>
      <p className="font-mono text-sm text-ink-muted">{pattern.shape}</p>

      {pattern.known.length > 0 && (
        <div>
          <p className="text-sm font-semibold">{t('pattern.known')}</p>
          <ul className="mt-1 space-y-1">
            {pattern.known.map((k) => (
              <li key={k.shape} className="font-mono text-sm">
                <span className="font-bold">{k.example}</span>
                <span className="ml-3 text-ink-muted">{k.shape}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-ink-muted">{t('pattern.shapeHelp')}</p>
        </div>
      )}

      {pattern.pending && <p className="text-sm font-semibold">{t('pattern.pending')}</p>}

      <p className="text-lg font-bold">{t('pattern.areYouSure')}</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button
          ref={confirmRef}
          variant="danger"
          onClick={onConfirm}
          disabled={busy}
          className="min-h-14 flex-1 text-lg"
        >
          {t('pattern.confirm')}
        </Button>
        <Button
          variant="secondary"
          onClick={onBack}
          disabled={busy}
          className="min-h-14 flex-1 text-lg"
        >
          {t('pattern.back')}
        </Button>
      </div>
    </section>
  );
}
