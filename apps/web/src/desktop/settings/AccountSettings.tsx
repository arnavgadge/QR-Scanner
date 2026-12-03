import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useI18n } from '../../hooks/useI18n';
import { msg, type Text } from '../../i18n';
import { errorText, toAppError } from '../../services/errors';
import { MIN_ADMIN_PASSWORD } from '../AdminEntry';
import { desktopBridge, type DesktopInfo } from '../bridge';
import { desktopCall } from '../call';
import { NewRecoveryCode } from '../pages/BackupSection';

/** Settings › Account: change the admin password; a new recovery code (on the main computer). */
export default function AccountSettings() {
  const { t, text } = useI18n();
  const [info, setInfo] = useState<DesktopInfo | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: Text } | null>(null);
  useEffect(() => {
    void desktopBridge()?.info().then(setInfo);
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (next.length < MIN_ADMIN_PASSWORD) {
      return setMessage({
        ok: false,
        text: msg('users.passwordTooShort', { min: MIN_ADMIN_PASSWORD }),
      });
    }
    if (next !== again) return setMessage({ ok: false, text: msg('recovery.mismatch') });
    setBusy(true);
    try {
      await desktopCall('admin.changePassword', { currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setAgain('');
      setMessage({ ok: true, text: msg('account.passwordChanged') });
    } catch (err) {
      setMessage({ ok: false, text: errorText(toAppError(err)) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="page-title" className="max-w-xl space-y-8">
      <h1 id="page-title" className="text-2xl font-bold sm:text-3xl">
        {t('settings.account')}
      </h1>
      <form
        onSubmit={(e) => void submit(e)}
        noValidate
        className="space-y-4 rounded-lg border border-line bg-surface p-5"
        data-testid="change-password"
      >
        <h2 className="text-lg font-bold">{t('account.changePassword')}</h2>
        <TextField
          label={t('account.currentPassword')}
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          disabled={busy}
        />
        <TextField
          label={t('account.newPassword')}
          hint={t('admin.createHelp', { min: MIN_ADMIN_PASSWORD })}
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          disabled={busy}
        />
        <TextField
          label={t('admin.passwordAgain')}
          type="password"
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          disabled={busy}
        />
        {message && (
          <p
            role={message.ok ? 'status' : 'alert'}
            className={message.ok ? 'font-semibold text-success' : 'font-semibold text-danger'}
          >
            {text(message.text)}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {t('account.changePassword')}
        </Button>
      </form>
      {info?.mode === 'server' ? (
        <NewRecoveryCode />
      ) : (
        <p className="rounded-md bg-info-soft px-3 py-2 text-sm text-info">
          {t('account.recoveryOnMain')}
        </p>
      )}
    </section>
  );
}
