import { useEffect, useState } from 'react';
import { useConnection } from '../../hooks/useConnection';
import { useI18n } from '../../hooks/useI18n';
import { recordedBy } from '../../features/stations/recordedBy';
import { desktopBridge, type DesktopInfo } from '../bridge';
import { ConnectionPill } from '../HomeLayout';
import { ResetComputer } from '../pages/ResetComputer';
import { AdminIdle, AdvancedInfo, ThisComputer } from '../pages/StationsPage';
import { useStationProfile } from '../useStationProfile';

/**
 * Settings › This computer: what it is, Start with Windows, export diagnostics, the admin
 * sign-out time, version and Advanced, and "Start over".
 */
export default function ComputerSettings() {
  const { t } = useI18n();
  const connection = useConnection();
  const { profile } = useStationProfile();
  const [info, setInfo] = useState<DesktopInfo | null>(null);
  useEffect(() => {
    void desktopBridge()?.info().then(setInfo);
  }, [connection]);
  return (
    <section aria-labelledby="page-title" className="space-y-6">
      <h1 id="page-title" className="text-2xl font-bold sm:text-3xl">
        {t('settings.computer')}
      </h1>
      <dl className="grid max-w-2xl gap-2 rounded-lg border border-line bg-surface p-4 sm:grid-cols-[12rem_1fr]">
        <dt className="text-ink-muted">{t('settings.mode')}</dt>
        <dd className="font-semibold">
          {info?.mode === 'server' ? t('setup.server') : t('setup.node')}
        </dd>
        <dt className="text-ink-muted">{t('settings.stationName')}</dt>
        <dd className="font-semibold" data-testid="this-station-name">
          {profile ? recordedBy(t, profile.name, profile.operatorName) : '—'}
        </dd>
        <dt className="text-ink-muted">{t('settings.connection')}</dt>
        <dd>
          <ConnectionPill />
        </dd>
        <dt className="text-ink-muted">{t('settings.appVersion')}</dt>
        <dd className="font-mono">{info?.appVersion ?? '—'}</dd>
      </dl>
      {info && <ThisComputer />}
      <AdminIdle />
      {info && <AdvancedInfo info={info} />}
      <ResetComputer />
    </section>
  );
}
