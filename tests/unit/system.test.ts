import { describe, expect, it } from 'vitest';
import { HemClient, HemProtocolError, HemRemoteLockError, HemUnsupportedError, MIN_FIRMWARE_VERSION } from '../../src/index.js';
import { FakeFetch } from '../support/fake-fetch.js';

const base = { ctx: 3, uptime: 1234, temp: 31, fls_state: 0, cc_mode: 0 };
const clientWith = (fake: FakeFetch, url = 'https://my.ence.do'): HemClient => new HemClient({ url, fetch: fake.fetch });

describe('system.status', () => {
  // verifies: REQ-SYS-001
  it('sends GET /api/system/status with no header and no body', async () => {
    const fake = new FakeFetch().on('GET', '/api/system/status', { body: base });
    await clientWith(fake).system.status();
    expect(fake.last.method).toBe('GET');
    expect(fake.last.url.href).toBe('https://my.ence.do/api/system/status');
    expect(fake.last.headers).toEqual({});
    expect(fake.last.body).toBeUndefined();
  });

  // verifies: REQ-SYS-001
  it('maps a minimal response of an initialised device with the clock unset', async () => {
    const fake = new FakeFetch().on('GET', '/api/system/status', { body: base });
    expect(await clientWith(fake).system.status()).toEqual({
      initialised: true,
      clockSet: false,
      ctx: 3,
      uptime: 1234,
      temp: 31,
      flsState: 0,
      ccMode: 0,
      trustedTime: true,
      fwUpgrade: false,
      keyStorageLocked: false,
      keyChainBroken: false,
    });
  });

  // verifies: REQ-SYS-001
  it('maps the two reply examples of the reference (OAS 1581-1602)', async () => {
    const ppa = { ctx: 0, uptime: 512, ts: '2026-10-25T10:00:00Z', time: 1792922400, storage: ['7811071:rw', '7811071:-'], temp: 31, fls_state: 0, cc_mode: 0 };
    const epaFresh = { inited: false, https: false, hostname: '_unknown_.cloud.ence.do', ctx: 0, uptime: 37, temp: 29, fls_state: 0, cc_mode: 0 };
    const fake = new FakeFetch().on('GET', '/api/system/status', { body: ppa }, { body: epaFresh });
    const client = clientWith(fake);
    expect(await client.system.status()).toEqual({
      initialised: true, clockSet: true, ts: '2026-10-25T10:00:00Z', time: 1792922400, storage: ['7811071:rw', '7811071:-'],
      ctx: 0, uptime: 512, temp: 31, flsState: 0, ccMode: 0, trustedTime: true, fwUpgrade: false, keyStorageLocked: false, keyChainBroken: false,
    });
    expect(await client.system.status()).toEqual({
      initialised: false, clockSet: false, https: false, hostname: '_unknown_.cloud.ence.do',
      ctx: 0, uptime: 37, temp: 29, flsState: 0, ccMode: 0, trustedTime: true, fwUpgrade: false, keyStorageLocked: false, keyChainBroken: false,
    });
  });

  // verifies: REQ-SYS-001
  it('reports the clock set when ts or time is present, and maps every conditional field', async () => {
    const full = {
      ...base,
      inited: false,
      https: true,
      hostname: 'my.ence.do',
      tts: false,
      ts: '2026-10-05T12:00:00Z',
      time: 1791201600,
      storage: ['1024:rw', '0:-'],
      format: 'done',
      fw_upgrade: true,
      fls_state: 4,
      cc_mode: 5,
      logger: 'write',
      defrag: 'service',
      keystore: 'broken',
      unknown_future_field: 1,
    };
    const fake = new FakeFetch()
      .on('GET', '/api/system/status', { body: full }, { body: { ...base, ts: '2026-10-05T12:00:00Z' } }, { body: { ...base, time: 5 } });
    const client = clientWith(fake, 'http://192.168.7.1');
    expect(await client.system.status()).toEqual({
      initialised: false,
      clockSet: true,
      time: 1791201600,
      ts: '2026-10-05T12:00:00Z',
      ctx: 3,
      uptime: 1234,
      temp: 31,
      flsState: 4,
      ccMode: 5,
      trustedTime: false,
      fwUpgrade: true,
      https: true,
      hostname: 'my.ence.do',
      storage: ['1024:rw', '0:-'],
      format: 'done',
      logger: 'write',
      defrag: 'service',
      keystore: 'broken',
      keyStorageLocked: true,
      keyChainBroken: true,
    });
    expect((await client.system.status()).clockSet).toBe(true);
    expect((await client.system.status()).clockSet).toBe(true);
  });

  // verifies: REQ-SYS-001, REQ-API-006
  it.each(['open', 'write', 'rename', 'mqtt', 'queue', 'future-problem'])('passes the logger value %s through', async (logger) => {
    const fake = new FakeFetch().on('GET', '/api/system/status', { body: { ...base, logger } });
    const status = await clientWith(fake).system.status();
    expect(status.logger).toBe(logger);
    expect(status).toMatchObject({ keyStorageLocked: false, keyChainBroken: false });
  });

  // verifies: REQ-SYS-001, REQ-API-006
  it('passes defrag and keystore through and sets the flags only for the documented values', async () => {
    const fake = new FakeFetch()
      .on('GET', '/api/system/status', { body: { ...base, defrag: 'service' } }, { body: { ...base, keystore: 'broken' } }, { body: { ...base, defrag: 'other', keystore: 'other' } });
    const client = clientWith(fake);
    expect(await client.system.status()).toMatchObject({ defrag: 'service', keyStorageLocked: true, keyChainBroken: false });
    expect(await client.system.status()).toMatchObject({ keystore: 'broken', keyStorageLocked: false, keyChainBroken: true });
    expect(await client.system.status()).toMatchObject({ defrag: 'other', keystore: 'other', keyStorageLocked: false, keyChainBroken: false });
  });

  // verifies: REQ-SYS-001
  it.each(['ctx', 'uptime', 'temp', 'fls_state', 'cc_mode'])('requires %s (OAS 10011), naming it', async (field) => {
    const body: Record<string, unknown> = { ...base };
    delete body[field];
    const fake = new FakeFetch().on('GET', '/api/system/status', { body });
    const error = await clientWith(fake).system.status().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toContain(`"${field}"`);
  });

  // verifies: REQ-SYS-001, REQ-API-002
  it('raises HemRemoteLockError for the 503 of a remotely soft-bricked device', async () => {
    const fake = new FakeFetch().on('GET', '/api/system/status', { status: 503 });
    await expect(clientWith(fake).system.status()).rejects.toThrow(HemRemoteLockError);
  });

  it('rejects a field of the wrong type, naming it', async () => {
    const fake = new FakeFetch().on('GET', '/api/system/status', { body: { ...base, uptime: '12' } });
    await expect(clientWith(fake).system.status()).rejects.toThrow(/"uptime"/);
  });
});

describe('system.version', () => {
  const version = {
    hwv: 'PPA rev 2.2',
    fwv: 'HEM-1.2.2',
    fwk: 'AAECAw==',
    fws: '-_-_',
  };

  // verifies: REQ-SYS-002
  it('sends GET /api/system/version with no header and returns strings and bytes', async () => {
    const fake = new FakeFetch().on('GET', '/api/system/version', { body: version });
    expect(await clientWith(fake).system.version()).toEqual({
      hwv: 'PPA rev 2.2',
      fwv: 'HEM-1.2.2',
      fwk: Uint8Array.from([0, 1, 2, 3]),
      fws: Uint8Array.from([0xfb, 0xff, 0xbf]),
    });
    expect(fake.last.method).toBe('GET');
    expect(fake.last.path).toBe('/api/system/version');
    expect(fake.last.headers).toEqual({});
    expect(fake.last.body).toBeUndefined();
  });

  // verifies: REQ-SYS-002, REQ-API-004
  it('includes the conditional fields when sent, binary ones as bytes', async () => {
    const fake = new FakeFetch().on('GET', '/api/system/version', {
      body: { ...version, blv: 'BL-1.0', blk: 'BAU=', bls: 'Bgc', sd_csd: '00ff', sd_cid: 'AB12', uis: 'CAk=' },
    });
    expect(await clientWith(fake).system.version()).toEqual({
      hwv: 'PPA rev 2.2',
      fwv: 'HEM-1.2.2',
      fwk: Uint8Array.from([0, 1, 2, 3]),
      fws: Uint8Array.from([0xfb, 0xff, 0xbf]),
      blv: 'BL-1.0',
      blk: Uint8Array.from([4, 5]),
      bls: Uint8Array.from([6, 7]),
      sdCsd: Uint8Array.from([0x00, 0xff]),
      sdCid: Uint8Array.from([0xab, 0x12]),
      uis: Uint8Array.from([8, 9]),
    });
  });

  // verifies: REQ-SYS-002
  it.each(['hwv', 'fwv', 'fwk', 'fws'])('requires %s', async (field) => {
    const body: Record<string, unknown> = { ...version };
    delete body[field];
    const fake = new FakeFetch().on('GET', '/api/system/version', { body });
    await expect(clientWith(fake).system.version()).rejects.toThrow(HemProtocolError);
  });

  it('rejects malformed base64 in a binary field, naming it', async () => {
    const fake = new FakeFetch().on('GET', '/api/system/version', { body: { ...version, fwk: 'not base64!' } });
    await expect(clientWith(fake).system.version()).rejects.toThrow(/"fwk"/);
  });
});

describe('system.version on firmware 1.3.1', () => {
  // The PPA reply example of the reference (OAS 1662-1673): a release build with the CIDs and the bootloader group.
  const ppa = {
    hwv: 'PPA rev 2.2',
    fwv: 'Encedo nGINE FW v1.3.1',
    fwk: 'un9NTSLCRnLDkS/ixTG5HICVH9wzPncpLnCKk9/ZsHc=',
    fws: 'XgMKbax7cifkMWC8ZFypcBghcj/akwbI6E3CCMieAnoUjWdrvw4IO4RHfqfisvxGfBbFyHJniTVRorjfw7cWtg==',
    fwc: 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi',
    blv: 'Encedo Secure Bootloader v2.0.2',
    blk: '6d7ldUTY1tXhp4q131PcUY67rTND1cpUF4uUX1TYKgQ=',
    bls: '7c5ee794usph3MBmjgiyW4hFzxC3A8NCv4SQrmmhyHxuJA9RI9TZZnzEZjWwiFkxr2b2lX/gIRmMcmjp8Qa4Dg==',
    blc: 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi',
    uis: '2W/AbJwPedopPVrMvEXjxvAgZ2+goyuAly0mQF9ymDs=',
  };

  // verifies: REQ-SYS-002, REQ-API-004
  it('passes the release CIDs fwc and blc through as strings, fwk as the 32 bytes of the application key', async () => {
    const fake = new FakeFetch().on('GET', '/api/system/version', { body: ppa });
    const version = await clientWith(fake).system.version();
    expect(version.fwc).toBe(ppa.fwc);
    expect(version.blc).toBe(ppa.blc);
    expect(version.fwk).toHaveLength(32);
    expect(version.fws).toHaveLength(64);
    expect(version.blk).toHaveLength(32);
    expect(version.uis).toHaveLength(32);
    expect(fake.last.headers).toEqual({});
  });

  // verifies: REQ-SYS-002
  it('leaves the CIDs and the bootloader group out when the build has none (the EPA example, OAS 1674-1680)', async () => {
    const epa = { hwv: 'EPA rev 1.0 @3', fwv: ppa.fwv, fwk: ppa.fwk, fws: ppa.fws };
    const fake = new FakeFetch().on('GET', '/api/system/version', { body: epa });
    const version = await clientWith(fake).system.version();
    expect(Object.keys(version).sort()).toEqual(['fwk', 'fws', 'fwv', 'hwv']);
    expect(version.hwv).toBe('EPA rev 1.0 @3');
  });
});

describe('system.checkFirmwareSupport', () => {
  const reply = (fwv: string): Record<string, string> => ({ hwv: 'PPA rev 2.2', fwv, fwk: 'AQI=', fws: 'AwQ=' });
  const check = async (fwv: string): Promise<unknown> => {
    const fake = new FakeFetch().on('GET', '/api/system/version', { body: reply(fwv) });
    const result = await clientWith(fake).system.checkFirmwareSupport().catch((e: unknown) => e);
    expect(fake.requests.map((r) => `${r.method} ${r.path} ${Object.keys(r.headers).length}`)).toEqual(['GET /api/system/version 0']);
    return result;
  };

  // verifies: REQ-SYS-033
  it.each([
    ['Encedo nGINE FW v1.3.0', { major: 1, minor: 3, patch: 0 }],
    ['Encedo nGINE FW v1.3.1', { major: 1, minor: 3, patch: 1 }],
    ['Encedo nGINE FW v1.3.1-DIAG', { major: 1, minor: 3, patch: 1 }],
    ['Encedo nGINE FW v1.3.1-DEBUG', { major: 1, minor: 3, patch: 1 }],
    ['Encedo nGINE FW v1.3.1-sim', { major: 1, minor: 3, patch: 1 }],
    ['Encedo nGINE FW v1.4.0', { major: 1, minor: 4, patch: 0 }],
    ['Encedo nGINE FW v2.0.0', { major: 2, minor: 0, patch: 0 }],
    ['Encedo nGINE FW v1.3.12 build 7', { major: 1, minor: 3, patch: 12 }],
  ])('accepts %s and reports the parsed version with the version result', async (fwv, firmware) => {
    const result = await check(fwv);
    expect(result).toMatchObject({ hwv: 'PPA rev 2.2', fwv, fwk: Uint8Array.from([1, 2]), fws: Uint8Array.from([3, 4]), firmware });
  });

  // verifies: REQ-SYS-033
  it.each(['Encedo nGINE FW v1.2.2', 'Encedo nGINE FW v1.2.2-DIAG', 'Encedo nGINE FW v1.2.9', 'Encedo nGINE FW v0.9.0'])(
    'raises HemUnsupportedError for %s, naming the found version and 1.3.0, with the upgrade note',
    async (fwv) => {
      const error = await check(fwv);
      expect(error).toBeInstanceOf(HemUnsupportedError);
      const found = /v(\d+\.\d+\.\d+)/.exec(fwv)?.[1] as string;
      expect((error as HemUnsupportedError).message).toContain(found);
      expect((error as HemUnsupportedError).message).toContain(MIN_FIRMWARE_VERSION);
      expect((error as HemUnsupportedError).message).toContain('0.2.1');
      expect((error as HemUnsupportedError).message).toContain('wiped and initialised again');
      expect((error as HemUnsupportedError).operation).toBe('system.checkFirmwareSupport');
    },
  );

  // verifies: REQ-SYS-033
  it.each(['HEM-1.2.2', 'Encedo nGINE FW', 'Encedo nGINE FW 1.3.1', 'Encedo nGINE FW v1.3', 'Encedo nGINE FWv1.3.1', 'Encedo nGINE FW v1.3.1x', ''])(
    'raises HemProtocolError for an fwv without a version (%j)',
    async (fwv) => {
      const error = await check(fwv);
      expect(error).toBeInstanceOf(HemProtocolError);
      expect((error as HemProtocolError).message).toContain('cannot read a firmware version');
    },
  );

  // verifies: REQ-SYS-033
  it('takes the last version token of fwv', async () => {
    expect(await check('Encedo nGINE FW v1.2.2 then v1.3.1')).toMatchObject({ firmware: { major: 1, minor: 3, patch: 1 } });
    expect(await check('Encedo nGINE FW v1.3.1 then v1.2.2')).toBeInstanceOf(HemUnsupportedError);
  });

  it('exports the minimum version', () => {
    expect(MIN_FIRMWARE_VERSION).toBe('1.3.0');
  });
});
