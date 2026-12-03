import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useI18n } from '../../hooks/useI18n';
import { desktopBridge } from '../bridge';

/** The word that must be typed (the same in every language, so it can be typed on any keyboard). */
export const RESET_WORD = 'RESET';

/**
 * "Start over": back to the first screen, where this computer is set up again as the main
 * computer or as a station. The old data is moved to a backup folder, not deleted.
 */
export function ResetComputer() {
  const { t } = useI18n();
  const [typed, setTyped] = useState('');
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);

  const reset = async (e: FormEvent) => {
    e.preventDefault();
    if (typed.trim().toUpperCase() !== RESET_WORD || working) return;
    setWorking(true);
    setFailed(false);
    try {
      const r = await desktopBridge()?.resetComputer();
      // On success the app restarts by itself; this page disappears.
      if (!r?.ok) throw new Error('reset failed');
    } catch {
      setFailed(true);
      setWorking(false);
    }
  };

  return (
    <section
      aria-labelledby="reset-title"
      className="space-y-3 rounded-lg border-2 border-danger bg-danger-soft p-4"
      data-testid="reset-computer"
    >
      <h2 id="reset-title" className="text-lg font-bold text-danger">
        {t('reset.title')}
      </h2>
      <p>{t('reset.body')}</p>
      <form onSubmit={reset} className="space-y-3" noValidate>
        <TextField
          label={t('reset.type', { word: RESET_WORD })}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          lang="en"
        />
        {failed && (
          <p role="alert" className="font-semibold text-danger">
            {t('reset.failed')}
          </p>
        )}
        <Button
          type="submit"
          variant="danger"
          disabled={working || typed.trim().toUpperCase() !== RESET_WORD}
        >
          {working ? t('reset.working') : t('reset.button')}
        </Button>
      </form>
    </section>
  );
}
