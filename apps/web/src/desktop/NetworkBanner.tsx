import { useEffect, useState } from 'react';
import { useI18n } from '../hooks/useI18n';
import { desktopBridge, type DesktopInfo } from './bridge';

/**
 * Admin pages (desktop): Windows marks the network as Public, so the firewall rules don't apply
 * and the main computer and stations can't find each other. Names the network and says how to fix it.
 */
export default function NetworkBanner() {
  const { t } = useI18n();
  const [info, setInfo] = useState<DesktopInfo | null>(null);
  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    const load = () =>
      void bridge
        .info()
        .then(setInfo)
        .catch(() => undefined);
    load();
    // The main process re-checks every few minutes and sends 'cluster' when the answer changes.
    return bridge.on((e) => {
      if (e.type === 'cluster') load();
    });
  }, []);
  if (!info || info.publicNetworks.length === 0) return null;
  const name = info.publicNetworks.join(', ');
  return (
    <p
      role="alert"
      className="mb-4 rounded-md bg-danger-soft p-3 font-semibold text-danger"
      data-testid="public-network-banner"
    >
      {t(info.mode === 'server' ? 'network.publicServer' : 'network.publicStation', { name })}
    </p>
  );
}
