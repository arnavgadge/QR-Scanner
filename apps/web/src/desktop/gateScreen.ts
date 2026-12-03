import type { DesktopInfo } from './bridge';
import type { StationProfile } from './protocol';

export type GateScreen = 'loading' | 'setup' | 'retired' | 'station-setup' | 'app';

/**
 * What the desktop app shows before the app itself:
 *   setup          first launch only: "Main computer" or "Station" (stations then pair)
 *   station-setup  a newly paired station only: its name and usual operator, once
 *   retired        a former main computer after a promotion
 *   app            everything else: straight to the scan page, no sign-in
 * The main computer never gets the station setup (its own station is named "Main computer").
 */
export function gateScreen(
  info: Pick<DesktopInfo, 'mode' | 'role'> | null,
  profile: Pick<StationProfile, 'configured'> | null,
): GateScreen {
  if (!info) return 'loading';
  if (!info.mode) return 'setup';
  if (info.role === 'retired') return 'retired';
  // Profile unknown (main computer not reachable yet): open the app; its banner explains.
  if (info.mode === 'node' && profile && !profile.configured) return 'station-setup';
  return 'app';
}
