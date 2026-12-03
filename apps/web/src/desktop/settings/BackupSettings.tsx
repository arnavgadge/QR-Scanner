import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../hooks/useI18n';
import { desktopBridge, type DesktopInfo } from '../bridge';
import { BackupPage } from '../pages/StationsPage';

/** On the backup station itself: how current its copy is, and "Make this the main computer". */
function ThisIsBackup() {
  const { t, dateTime } = useI18n();
  const [info, setInfo] = useState<DesktopInfo | null>(null);
  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    const read = () => void bridge.info().then(setInfo);
    read();
    return bridge.on((e) => {
      if (e.type === 'cluster') read();
    });
  }, []);
  if (info?.role !== 'backup' || !info.backupCopy) return null;
  const copy = info.backupCopy;
  return (
    <section
      aria-labelledby="backup-title"
      className="space-y-3 rounded-lg border-2 border-info bg-info-soft p-4"
      data-testid="this-backup"
    >
      <h2 id="backup-title" className="text-lg font-bold">
        {t('backup.thisIsBackup')}
      </h2>
      <p>{t('backup.thisIsBackupHelp')}</p>
      <p className="font-semibold">
        {copy.copyProgress !== null ? (
          t('backup.receivingFirst', { percent: copy.copyProgress })
        ) : (
          <>
            {copy.receiving ? t('backup.receiving') : t('backup.notReceiving')}
            {' · '}
            {t('backup.lastCopied', {
              time: copy.lastCopiedAt ? dateTime(copy.lastCopiedAt) : t('promote.never'),
            })}
          </>
        )}
      </p>
      <Link
        to="/promote"
        className="inline-flex min-h-14 items-center justify-center rounded-md bg-danger px-5 text-lg font-semibold text-on-accent"
        data-testid="open-promote"
      >
        {t('promote.button')}
      </Link>
    </section>
  );
}

/** Settings › Backup computer. */
export default function BackupSettings() {
  return (
    <div className="space-y-6">
      <ThisIsBackup />
      <BackupPage />
    </div>
  );
}
