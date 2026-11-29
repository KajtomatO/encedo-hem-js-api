// Firmware 1.3.1 replies carry members the 0.2.1 parsers did not know. The
// system replies now read them (STEP-M4A-080); a member that is still unknown
// to the library — a later firmware's addition, the `X-Request-ID` echo — is
// ignored, not an error (REQ-API-006). The members below are taken from the
// 1.3.1 reply schemas.
import { describe, expect, it } from 'vitest';
import { HemClient } from '../../src/index.js';
import { loggedInClient, loginDevice } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

const clientWith = (fake: FakeFetch): HemClient => new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch });

describe('tolerant parsing of 1.3.1 replies', () => {
  // verifies: REQ-API-006, REQ-SYS-001
  it('reads the 1.3.1 status members (cc_mode, keystore, defrag, logger) and ignores unknown ones and the X-Request-ID echo', async () => {
    // SystemStatusReply, OAS 10008-10136: `cc_mode` is required since 1.3.0, `keystore` is new in 1.3.1.
    const body = { ctx: 3, uptime: 10, temp: 30, fls_state: 0, cc_mode: 0, tts: false, keystore: 'broken', defrag: 'service', logger: 'queue', later_member: { x: 1 } };
    const fake = new FakeFetch().on('GET', '/api/system/status', { body, headers: { 'x-request-id': 'abc' } });
    expect(await clientWith(fake).system.status()).toEqual({
      initialised: true,
      clockSet: false,
      ctx: 3,
      uptime: 10,
      temp: 30,
      flsState: 0,
      ccMode: 0,
      trustedTime: false,
      fwUpgrade: false,
      logger: 'queue',
      defrag: 'service',
      keystore: 'broken',
      keyStorageLocked: true,
      keyChainBroken: true,
    });
  });

  // verifies: REQ-API-006, REQ-SYS-002
  it('reads the 1.3.1 version members (fwc, blc) and ignores unknown ones', async () => {
    // SystemVersionReply, OAS 10137-10190.
    const body = { hwv: 'PPA', fwv: 'Encedo nGINE FW v1.3.1', fwk: 'AQI=', fws: 'AwQ=', fwc: 'cid1', blc: 'cid2', later_member: 1 };
    const fake = new FakeFetch().on('GET', '/api/system/version', { body });
    expect(await clientWith(fake).system.version()).toEqual({ hwv: 'PPA', fwv: 'Encedo nGINE FW v1.3.1', fwk: Uint8Array.from([1, 2]), fws: Uint8Array.from([3, 4]), fwc: 'cid1', blc: 'cid2' });
  });

  // verifies: REQ-API-006, REQ-SYS-008
  it('reads a 1.3.1 configuration without devid, with its policy, ignores unknown members, and has no devid member', async () => {
    // SystemConfigReply, OAS 10322-10420: `devid` removed (OAS 437, 2062-2063), `policy` required (OAS 10325, 10372-10377).
    const body = {
      iat: 1, uts: 2, eid: 'AQ==', eid_sign: 'Ag==', user: 'u', email: 'e', hostname: 'h', dnsd: true, trusted_ts: true, trusted_backend: false,
      allow_keysearch: true, policy: ['raw_ecdh_enabled'], origin: '*', ctx: 0, ip: '192.168.7.1/24', http_option_hsts: false, http_option_dosprot_mode: 2,
      spk: 'Aw==', nonce: 'BA==', later_member: [1],
    };
    const fake = loginDevice().on('GET', '/api/system/config', { body });
    const config = await loggedInClient(fake).system.config();
    expect(config.hostname).toBe('h');
    expect(config.policy).toEqual(['raw_ecdh_enabled']);
    expect('devid' in config).toBe(false);
    expect('later_member' in config).toBe(false);
  });

  // verifies: REQ-API-006, REQ-SYS-027
  it('reads the 1.3.1 self-test members (cc_mode, fls_raw, selftests) and ignores unknown ones', async () => {
    // SystemSelftestReply, OAS 10191-10246.
    const body = {
      last_selftest_ts: 0, last_fls_state: 0, last_entropytest_ts: 1, last_kat_ts: 2, fls_state: 0, selftest_ts: 3, cc_mode: 0, fls_raw: 0,
      selftests: { kat: true, trng: true, temp: true, integrity: true }, repo_stats: { total: 1, deleted: 0, invalid: 0, fragmented: 0, freeslots: 9, later: 1 }, later_member: 1,
    };
    const fake = loginDevice().always('GET', '/api/system/status', { body: { ctx: 0, uptime: 1, temp: 30, fls_state: 0, cc_mode: 0 } }).on('GET', '/api/system/selftest', { body });
    const result = await loggedInClient(fake).system.selftest();
    expect(result).toMatchObject({ ccMode: 0, flsRaw: 0, selftests: { kat: true, trng: true, temp: true, integrity: true } });
    expect(result.repoStats).toEqual({ total: 1, deleted: 0, invalid: 0, fragmented: 0, freeslots: 9 });
    expect('later_member' in result).toBe(false);
  });
});
