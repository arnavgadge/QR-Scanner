import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { LoadingState } from '../components/common/LoadingState';
import { Button } from '../components/ui/Button';
import { TextField } from '../components/ui/TextField';
import { useAuth } from '../hooks/useAuth';
import { useConnection } from '../hooks/useConnection';
import { useI18n } from '../hooks/useI18n';
import { msg, type Text } from '../i18n';
import { errorText, toAppError } from '../services/errors';
import { adminEntryState } from './adminEntryState';
import { desktopBridge, type DesktopInfo } from './bridge';
import { desktopCall } from './call';
import { ResetComputer } from './pages/ResetComputer';
import { RecoveryCodeNotice } from './RecoveryCodeNotice';

/** Same rule as the server (MIN_PASSWORD_LENGTH). */
export const MIN_ADMIN_PASSWORD = 8;

/**
 * Behind the navbar's "Admin" button: the admin password (created on the first click on the
 * main computer), then Settings. Nothing about companies, labels, printers or stations is
 * reachable before this.
 */
export default function AdminEntry() {
  const { t } = useI18n();
  const auth = useAuth();
  const connection = useConnection();
  const [info, setInfo] = useState<DesktopInfo | null>(null);
  const [hasAdmin, setHasAdmin] = useState<boolean | null | undefined>(undefined);

  useEffect(() => {
    void desktopBridge()?.info().then(setInfo);
  }, []);
  useEffect(() => {
    let live = true;
    desktopCall('admin.status', {})
      .then((s) => live && setHasAdmin(s.hasAdmin))
      .catch(() => live && setHasAdmin(null));
    return () => {
      live = false;
    };
  }, [connection]);

  const state = adminEntryState({
    auth:
      auth.status === 'loading'
        ? 'loading'
        : auth.status === 'ready' && auth.user.role === 'admin'
          ? 'signed-in'
          : 'signed-out',
    hasAdmin,
    isMainComputer: info?.mode === 'server',
  });

  if (state === 'settings') return <Navigate to="/settings" replace />;
  if (state === 'loading' || !info) return <LoadingState />;
  return (
    <section aria-labelledby="admin-title" className="mx-auto max-w-xl space-y-4">
      {state === 'create' && <CreateAdminPassword />}
      {state === 'create-on-main' && <CreateOnMain />}
      {state === 'login' && <AdminLogin info={info} online={connection === 'online'} />}
      <Link to="/" className="inline-flex min-h-touch items-center underline">
        {t('admin.backToScan')}
      </Link>
    </section>
  );
}

function CreateAdminPassword() {
  const { t, text } = useI18n();
  const auth = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<Text | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_ADMIN_PASSWORD) {
      return setError(msg('users.passwordTooShort', { min: MIN_ADMIN_PASSWORD }));
    }
    if (password !== again) return setError(msg('recovery.mismatch'));
    setBusy(true);
    try {
      setCode((await desktopCall('admin.create', { password })).recoveryCode);
    } catch (err) {
      setError(errorText(toAppError(err)));
      setBusy(false);
    }
  };

  // The recovery code is shown once; then the new administrator is signed in.
  if (code) {
    return (
      <RecoveryCodeNotice
        code={code}
        onDone={() => {
          void auth
            .signIn('', password)
            .then(() => navigate('/settings', { replace: true }))
            .catch(() => navigate('/admin', { replace: true }));
        }}
      />
    );
  }
  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      className="space-y-4 rounded-lg border border-line bg-surface p-5"
      data-testid="admin-create"
    >
      <h1 id="admin-title" className="text-2xl font-bold">
        {t('admin.createTitle')}
      </h1>
      <p className="text-ink-muted">{t('admin.createHelp', { min: MIN_ADMIN_PASSWORD })}</p>
      <TextField
        label={t('admin.password')}
        type="password"
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        disabled={busy}
        autoFocus
      />
      <TextField
        label={t('admin.passwordAgain')}
        type="password"
        autoComplete="new-password"
        value={again}
        onChange={(e) => setAgain(e.target.value)}
        disabled={busy}
      />
      {error && (
        <p role="alert" className="rounded-md bg-danger-soft p-3 font-semibold text-danger">
          {text(error)}
        </p>
      )}
      <Button type="submit" disabled={busy} className="min-h-14 w-full text-lg">
        {t('admin.create')}
      </Button>
    </form>
  );
}

function CreateOnMain() {
  const { t } = useI18n();
  return (
    <div
      className="space-y-2 rounded-lg border border-line bg-surface p-5"
      data-testid="admin-create-on-main"
    >
      <h1 id="admin-title" className="text-2xl font-bold">
        {t('nav.admin')}
      </h1>
      <p>{t('admin.createOnMain')}</p>
    </div>
  );
}

function AdminLogin({ info, online }: { info: DesktopInfo; online: boolean }) {
  const { t, text } = useI18n();
  const auth = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<Text | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) return setError(msg('login.passwordRequired'));
    setBusy(true);
    setError(null);
    try {
      await auth.signIn('', password);
      navigate('/settings', { replace: true });
    } catch (err) {
      setError(errorText(toAppError(err, msg('auth.signInFailed'))));
      setBusy(false);
    }
  };

  return (
    <>
      <form
        onSubmit={(e) => void submit(e)}
        noValidate
        className="space-y-4 rounded-lg border border-line bg-surface p-5"
        data-testid="admin-login"
      >
        <h1 id="admin-title" className="text-2xl font-bold">
          {t('login.adminTitle')}
        </h1>
        <TextField
          label={t('admin.password')}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={busy}
          autoFocus
        />
        {error && (
          <p role="alert" className="rounded-md bg-danger-soft p-3 font-semibold text-danger">
            {text(error)}
          </p>
        )}
        <Button type="submit" disabled={busy} className="min-h-14 w-full text-lg">
          {busy ? t('login.submitting') : t('login.submit')}
        </Button>
        {info.mode === 'server' && (
          <Link
            to="/recover"
            className="inline-flex min-h-touch items-center underline"
            data-testid="forgot-password"
          >
            {t('recovery.forgot')}
          </Link>
        )}
      </form>

      {/* No administrator can sign in while the main computer is down: what is still possible. */}
      {!online && info.mode === 'node' && (
        <div className="space-y-3 rounded-lg border border-line bg-surface p-5">
          <p className="font-semibold">{t('admin.mainUnreachable')}</p>
          {info.role === 'backup' ? (
            <Link
              to="/promote"
              className="inline-flex min-h-14 items-center justify-center rounded-md bg-danger px-5 text-lg font-semibold text-on-accent"
              data-testid="open-promote"
            >
              {t('promote.button')}
            </Link>
          ) : (
            <details>
              <summary className="cursor-pointer font-semibold">{t('reset.title')}</summary>
              <div className="mt-3">
                <ResetComputer />
              </div>
            </details>
          )}
        </div>
      )}
    </>
  );
}
