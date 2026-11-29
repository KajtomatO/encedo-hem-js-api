// Firmware 1.3.1 replies carry members the 0.2.1 parsers do not know; they
// are ignored, not errors (REQ-API-006). The members below are taken from the
// 1.3.1 reply schemas; the steps that start reading them update this test.
import { describe, expect, it } from 'vitest';
import { HemClient } from '../../src/index.js';
import { loggedInClient, loginDevice } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

const clientWith = (fake: FakeFetch): HemClient => new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch });

describe('tolerant parsing of 1.3.1 replies', () => {
  // verifies: REQ-API-006
  it('ignores the 1.3.1 status members it does not read (keystore, defrag, logger, cc_mode, X-Request-ID echo)', async () => {
    // SystemStatusReply, OAS 10008-10136: `cc_mode` is required since 1.3.0, `keystore` is new in 1.3.1.
    const body = { ctx: 3, uptime: 10, temp: 30, fls_state: 0, cc_mode: 0, tts: false, keystore: 'broken', defrag: 'service', logger: 'queue' };
    const fake = new FakeFetch().on('GET', '/api/system/status', { body, headers: { 'x-request-id': 'abc' } });
    expect(await clientWith(fake).system.status()).toEqual({
      initialised: true,
      clockSet: false,
      ctx: 3,
      uptime: 10,
      temp: 30,
      flsState: 0,
      trustedTime: false,
      fwUpgrade: false,
    });
  });

  // verifies: REQ-API-006
  it('ignores the 1.3.1 version members it does not read (fwc, blc)', async () => {
    // SystemVersionReply, OAS 10137-10190.
    const body = { hwv: 'PPA', fwv: 'Encedo nGINE FW v1.3.1', fwk: 'AQI=', fws: 'AwQ=', fwc: 'cid', blc: 'cid' };
    const fake = new FakeFetch().on('GET', '/api/system/version', { body });
    expect(await clientWith(fake).system.version()).toEqual({ hwv: 'PPA', fwv: 'Encedo nGINE FW v1.3.1', fwk: Uint8Array.from([1, 2]), fws: Uint8Array.from([3, 4]) });
  });

  // verifies: REQ-API-006, REQ-SYS-008
  it('reads a 1.3.1 configuration without devid, ignoring policy until it is exposed, and has no devid member', async () => {
    // SystemConfigReply, OAS 10322-10420: `devid` removed (OAS 437, 2062-2063), `policy` required (OAS 10325, 10372-10377).
    const body = {
      iat: 1, uts: 2, eid: 'AQ==', eid_sign: 'Ag==', user: 'u', email: 'e', hostname: 'h', dnsd: true, trusted_ts: true, trusted_backend: false,
      allow_keysearch: true, policy: ['raw_ecdh_enabled'], origin: '*', ctx: 0, ip: '192.168.7.1/24', http_option_hsts: false, http_option_dosprot_mode: 2,
      spk: 'Aw==', nonce: 'BA==',
    };
    const fake = loginDevice().on('GET', '/api/system/config', { body });
    const config = await loggedInClient(fake).system.config();
    expect(config.hostname).toBe('h');
    expect('devid' in config).toBe(false);
  });
});
