/**
 * Is this computer on a network Windows calls "Public"? Then the firewall rules (Private and
 * Domain only) block discovery: stations can't find the main computer. The app tells
 * administrators, naming the network, instead of changing the setting itself.
 *
 * Only networks with real connectivity count (IPv4 or IPv6 connectivity LocalNetwork or
 * Internet), and only on real adapters: Hyper-V/WSL switches, VPNs and other virtual adapters
 * are often "Public" and don't matter here.
 */
import { execFile } from 'node:child_process';
import { describeError, logger } from '../log';

const log = logger('network');

export interface ConnectionProfile {
  /** The network's name ("Office Wi-Fi"). */
  name: string;
  /** The adapter ("Wi-Fi", "Ethernet", "vEthernet (Default Switch)"). */
  alias: string;
  /** Public | Private | DomainAuthenticated */
  category: string;
  /** Disconnected | NoTraffic | Subnet | LocalNetwork | Internet */
  ipv4: string;
  ipv6: string;
  /** The adapter is a hardware interface (false for virtual ones; null if unknown). */
  hardware: boolean | null;
}

const CONNECTED = new Set(['LocalNetwork', 'Internet']);
const VIRTUAL_ADAPTER =
  /vEthernet|Hyper-V|WSL|VirtualBox|VMware|Loopback|VPN|TAP-|TAP |WireGuard|Tailscale|ZeroTier|OpenVPN|NordLynx|Npcap|Bluetooth/i;

/** The names of the Public networks that matter (connected, on a real adapter), without repeats. */
export function publicNetworks(profiles: ConnectionProfile[]): string[] {
  const names = profiles
    .filter(
      (p) =>
        p.category === 'Public' &&
        (CONNECTED.has(p.ipv4) || CONNECTED.has(p.ipv6)) &&
        p.hardware !== false &&
        !VIRTUAL_ADAPTER.test(p.alias),
    )
    .map((p) => p.name || p.alias);
  return [...new Set(names)];
}

/** Parses the PowerShell output below (one object, or an array of them). Bad input: []. */
export function parseProfiles(json: string): ConnectionProfile[] {
  let data: unknown;
  try {
    data = JSON.parse(json.trim() || '[]');
  } catch {
    return [];
  }
  const list = Array.isArray(data) ? data : [data];
  return list
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({
      name: String(x.name ?? ''),
      alias: String(x.alias ?? ''),
      category: String(x.category ?? ''),
      ipv4: String(x.ipv4 ?? ''),
      ipv6: String(x.ipv6 ?? ''),
      hardware: typeof x.hardware === 'boolean' ? x.hardware : null,
    }));
}

// Enums are turned into their names ("Public", "Internet") before ConvertTo-Json, which would
// otherwise write numbers. -InputObject @(...) always gives a JSON array.
const SCRIPT = `
$hw = @{}
Get-NetAdapter -IncludeHidden -ErrorAction SilentlyContinue | ForEach-Object { $hw[[int]$_.ifIndex] = [bool]$_.HardwareInterface }
$p = @(Get-NetConnectionProfile -ErrorAction SilentlyContinue | ForEach-Object {
  [pscustomobject]@{
    name = "$($_.Name)"; alias = "$($_.InterfaceAlias)"; category = "$($_.NetworkCategory)"
    ipv4 = "$($_.IPv4Connectivity)"; ipv6 = "$($_.IPv6Connectivity)"; hardware = $hw[[int]$_.InterfaceIndex]
  }
})
ConvertTo-Json -Compress -InputObject $p
`;

/** Windows only (elsewhere: []). Never throws; a failed check counts as "not Public". */
export function readConnectionProfiles(timeoutMs = 15_000): Promise<ConnectionProfile[]> {
  if (process.platform !== 'win32') return Promise.resolve([]);
  const encoded = Buffer.from(SCRIPT, 'utf16le').toString('base64');
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { timeout: timeoutMs, windowsHide: true },
      (err, stdout) => {
        if (err) log.warn(`could not read the network category: ${describeError(err)}`);
        resolve(err ? [] : parseProfiles(String(stdout)));
      },
    );
  });
}
