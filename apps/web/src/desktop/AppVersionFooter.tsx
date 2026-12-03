import { useEffect, useState } from 'react';
import { useI18n } from '../hooks/useI18n';
import { desktopBridge } from './bridge';

/** Admin pages (desktop): the app version, so a client can tell support which one they run. */
export default function AppVersionFooter() {
  const { t } = useI18n();
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    void desktopBridge()
      ?.info()
      .then((i) => setVersion(i.appVersion))
      .catch(() => undefined);
  }, []);
  if (!version) return null;
  return (
    <footer
      className="mt-10 border-t border-line pt-3 text-sm text-ink-muted"
      data-testid="app-version-footer"
    >
      {t('app.versionFooter', { version })}
    </footer>
  );
}
