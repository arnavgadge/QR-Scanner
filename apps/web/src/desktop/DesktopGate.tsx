import { useEffect, useState, type ReactNode } from 'react';
import { LoadingState } from '../components/common/LoadingState';
import { desktopBridge, type DesktopInfo } from './bridge';
import { gateScreen } from './gateScreen';
import { RetiredScreen } from './RetiredScreen';
import { DesktopSetup } from './setup/DesktopSetup';
import { StationProfileSetup } from './setup/StationProfileSetup';
import { useStationProfile } from './useStationProfile';

/**
 * Desktop app, before the scan screen: first launch (main computer or station; a station pairs
 * and gets its name once). After that the app opens straight to scanning, now and after every
 * restart; nobody signs in to scan. See gateScreen().
 */
export default function DesktopGate({ children }: { children: ReactNode }) {
  const [info, setInfo] = useState<DesktopInfo | null>(null);
  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    const read = () => void bridge.info().then(setInfo);
    read();
    // Promotion, a backup role, or this main computer being replaced.
    return bridge.on((e) => {
      if (e.type === 'cluster') read();
    });
  }, []);
  const { profile, setProfile } = useStationProfile(!!info?.mode);

  const screen = gateScreen(info, profile);
  if (screen === 'loading') return <LoadingState />;
  if (screen === 'setup') return <DesktopSetup />;
  if (screen === 'retired') return <RetiredScreen />;
  if (screen === 'station-setup' && profile) {
    return <StationProfileSetup profile={profile} onDone={setProfile} />;
  }
  return <>{children}</>;
}
