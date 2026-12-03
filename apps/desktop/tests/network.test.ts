import { describe, expect, it } from 'vitest';
import { parseProfiles, publicNetworks, type ConnectionProfile } from '../src/main/network';

const profile = (p: Partial<ConnectionProfile>): ConnectionProfile => ({
  name: 'Office Wi-Fi',
  alias: 'Wi-Fi',
  category: 'Public',
  ipv4: 'Internet',
  ipv6: 'NoTraffic',
  hardware: true,
  ...p,
});

describe('Public network check', () => {
  it('names a connected Public network on a real adapter', () => {
    expect(publicNetworks([profile({})])).toEqual(['Office Wi-Fi']);
    expect(publicNetworks([profile({ ipv4: 'LocalNetwork' })])).toEqual(['Office Wi-Fi']);
    expect(publicNetworks([profile({ ipv4: 'NoTraffic', ipv6: 'Internet' })])).toEqual([
      'Office Wi-Fi',
    ]);
  });

  it('ignores Private and Domain networks', () => {
    expect(publicNetworks([profile({ category: 'Private' })])).toEqual([]);
    expect(publicNetworks([profile({ category: 'DomainAuthenticated' })])).toEqual([]);
  });

  it('ignores networks without real connectivity', () => {
    for (const c of ['Disconnected', 'NoTraffic', 'Subnet', '']) {
      expect(publicNetworks([profile({ ipv4: c, ipv6: c })])).toEqual([]);
    }
  });

  it('ignores virtual adapters (Hyper-V, WSL, VPN)', () => {
    expect(
      publicNetworks([
        profile({
          name: 'Unidentified network',
          alias: 'vEthernet (Default Switch)',
          hardware: null,
        }),
        profile({ name: 'Unidentified network', alias: 'vEthernet (WSL)', hardware: false }),
        profile({ name: 'Company VPN', alias: 'Ethernet 3', hardware: false }),
        profile({ name: 'VPN', alias: 'OpenVPN TAP-Windows6' }),
      ]),
    ).toEqual([]);
  });

  it('lists each network once, Public ones only', () => {
    expect(
      publicNetworks([
        profile({}),
        profile({ alias: 'Ethernet' }),
        profile({ name: 'Home', category: 'Private' }),
      ]),
    ).toEqual(['Office Wi-Fi']);
  });
});

describe("parsing PowerShell's output", () => {
  it('reads an array, a single object, empty output and junk', () => {
    const one = {
      name: 'Office Wi-Fi',
      alias: 'Wi-Fi',
      category: 'Public',
      ipv4: 'Internet',
      ipv6: 'NoTraffic',
      hardware: true,
    };
    expect(parseProfiles(JSON.stringify([one]))).toEqual([one]);
    expect(parseProfiles(JSON.stringify(one))).toEqual([one]);
    expect(parseProfiles('')).toEqual([]);
    expect(parseProfiles('not json')).toEqual([]);
    expect(parseProfiles('[null, 3]')).toEqual([]);
    expect(parseProfiles(JSON.stringify([{ name: 'X', hardware: null }]))[0]).toMatchObject({
      name: 'X',
      hardware: null,
      category: '',
    });
  });
});
