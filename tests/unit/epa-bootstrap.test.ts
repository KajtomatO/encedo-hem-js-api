// The EPA bootstrap of a device that is not initialised (M4, firmware 1.3.1):
// `tls` and/or `att` on the configuration write without a token, each rule of
// the device checked before sending, the CSR of the derived attestation key as
// bytes, and the seed and the private key kept off every error.
import { describe, expect, it } from 'vitest';
import { type EpaBootstrap, HemBadRequestError, HemDeviceStateError, HemError, HemOperationFailedError, HemProtocolError, HemUnauthenticatedError, HemUnsupportedError, HemValidationError } from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes } from '../support/device.js';
import { FakeFetch, type ReplySpec } from '../support/fake-fetch.js';

/** The status of an EPA that is not initialised: no `storage` (PPA only, OAS 10049-10062). */
const EPA_FRESH = { inited: false, https: false, ctx: 0, uptime: 1, temp: 30, fls_state: 0, cc_mode: 0 };
const b64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const SEED = new Uint8Array(32).map((_, i) => 0xa0 + i);
const PKEY = new Uint8Array(51).map((_, i) => 0x50 + i);
const CRT = Uint8Array.from([0x30, 0x82, 1, 2]);
const ATT_CRT = Uint8Array.from([0x30, 0x81, 9]);
/** The `bootstrapAtt` reply example of OAS 2441-2446, shortened: the CSR of the derived key and `match`. */
const CSR = Uint8Array.from([0x30, 0x82, 1, 0x34]);

const device = (reply: ReplySpec, status: Record<string, unknown> = EPA_FRESH): FakeFetch =>
  loginDevice().always('GET', '/api/system/status', { body: status }).on('POST', '/api/system/config', reply);

describe('system.bootstrapEpa', () => {
  // verifies: REQ-SYS-042, REQ-API-004, REQ-AUTH-012
  it('sends tls and att with base64 of the given bytes and no Authorization header, and returns the CSR bytes and match', async () => {
    const fake = device({ body: { att: { csr: b64(CSR), match: true } } });
    const client = loggedInClient(fake);
    const result = await client.system.bootstrapEpa({ tls: { hostname: 'epa117.cloud.ence.do', pkey: PKEY, crt: CRT }, att: { seed: SEED, epoch: 0, crt: ATT_CRT } });
    expect(result).toEqual({ att: { csr: CSR, match: true } });
    const request = fake.requestsTo('POST', '/api/system/config')[0];
    expect(request?.url.href).toBe('https://my.ence.do/api/system/config');
    expect(request?.headers['authorization']).toBeUndefined();
    expect(request?.json()).toEqual({ tls: { hostname: 'epa117.cloud.ence.do', pkey: b64(PKEY), crt: b64(CRT) }, att: { seed: b64(SEED), epoch: 0, crt: b64(ATT_CRT) } });
    expect(loginScopes(fake)).toEqual([]);
  });

  // verifies: REQ-SYS-042
  it('returns an empty result for the empty 200 of tls alone, and the CSR without match for att without crt', async () => {
    const tlsOnly = device({ status: 200 });
    expect(await loggedInClient(tlsOnly).system.bootstrapEpa({ tls: { pkey: PKEY, crt: CRT } })).toEqual({});
    expect(tlsOnly.requestsTo('POST', '/api/system/config')[0]?.json()).toEqual({ tls: { pkey: b64(PKEY), crt: b64(CRT) } });
    const attOnly = device({ body: { att: { csr: b64(CSR) } } });
    expect(await loggedInClient(attOnly).system.bootstrapEpa({ att: { seed: SEED, epoch: 65_535 } })).toEqual({ att: { csr: CSR } });
    expect(attOnly.requestsTo('POST', '/api/system/config')[0]?.json()).toEqual({ att: { seed: b64(SEED), epoch: 65_535 } });
  });

  // verifies: REQ-SYS-042, REQ-API-006
  it.each<[unknown, string]>([
    [{ att: 'x' }, 'att'],
    [{ att: { match: true } }, 'csr'],
    [{ att: { csr: 'not base64!' } }, 'csr'],
    [{ att: { csr: 'MAA=', match: 'yes' } }, 'match'],
  ])('raises HemProtocolError for the reply %j naming %s', async (body, field) => {
    const fake = device({ body: body as Record<string, unknown> });
    const error = await loggedInClient(fake).system.bootstrapEpa({ att: { seed: SEED, epoch: 1 } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toContain(`"${field}"`);
  });

  // verifies: REQ-SYS-042, REQ-API-005
  it.each<[string, unknown, string]>([
    ['neither tls nor att', {}, 'bootstrap'],
    ['both undefined', { tls: undefined, att: undefined }, 'bootstrap'],
    ['not an object', 'tls', 'bootstrap'],
    ['an unknown member', { att: { seed: SEED, epoch: 0 }, wipeout: true }, 'bootstrap.wipeout'],
    ['a seed of 31 bytes', { att: { seed: new Uint8Array(31), epoch: 0 } }, 'att.seed'],
    ['a seed of 33 bytes', { att: { seed: new Uint8Array(33), epoch: 0 } }, 'att.seed'],
    ['a seed as text', { att: { seed: b64(SEED), epoch: 0 } }, 'att.seed'],
    ['epoch 65536', { att: { seed: SEED, epoch: 65_536 } }, 'att.epoch'],
    ['epoch 1.5', { att: { seed: SEED, epoch: 1.5 } }, 'att.epoch'],
    ['epoch -1', { att: { seed: SEED, epoch: -1 } }, 'att.epoch'],
    ['no epoch', { att: { seed: SEED } }, 'att.epoch'],
    ['an att.crt of 2049 bytes', { att: { seed: SEED, epoch: 0, crt: new Uint8Array(2049) } }, 'att.crt'],
    ['an empty att.crt', { att: { seed: SEED, epoch: 0, crt: new Uint8Array(0) } }, 'att.crt'],
    ['a pkey of 129 bytes', { tls: { pkey: new Uint8Array(129), crt: CRT } }, 'tls.pkey'],
    ['an empty pkey', { tls: { pkey: new Uint8Array(0), crt: CRT } }, 'tls.pkey'],
    ['no tls.crt', { tls: { pkey: PKEY } }, 'tls.crt'],
    ['a hostname of 56 characters', { tls: { hostname: 'h'.repeat(56), pkey: PKEY, crt: CRT } }, 'tls.hostname'],
    ['an empty hostname', { tls: { hostname: '', pkey: PKEY, crt: CRT } }, 'tls.hostname'],
    ['a hostname with a tab', { tls: { hostname: 'a\tb', pkey: PKEY, crt: CRT } }, 'tls.hostname'],
    ['the PPA bundle form', { tls: { emp: CRT, key: 'k', crt: CRT } }, 'tls.emp'],
  ])('refuses %s before sending (parameter %s)', async (_, bootstrap, parameter) => {
    const fake = device({ status: 200 });
    const error = await loggedInClient(fake).system.bootstrapEpa(bootstrap as EpaBootstrap).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-042
  it('accepts the boundary values: epoch 0 and 65535, a pkey of 128 bytes, an att.crt of 2048 bytes, a hostname of 55 characters', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: EPA_FRESH }).always('POST', '/api/system/config', { status: 200 });
    const client = loggedInClient(fake);
    await client.system.bootstrapEpa({ tls: { hostname: 'h'.repeat(55), pkey: new Uint8Array(128), crt: CRT }, att: { seed: SEED, epoch: 0, crt: new Uint8Array(2048) } });
    await client.system.bootstrapEpa({ att: { seed: SEED, epoch: 65_535 } });
    expect(fake.requestsTo('POST', '/api/system/config')).toHaveLength(2);
  });

  // verifies: REQ-SYS-042, REQ-API-003
  it.each<[number, new (...args: never[]) => HemError]>([
    [409, HemDeviceStateError],
    [406, HemOperationFailedError],
    [400, HemBadRequestError],
    [401, HemUnauthenticatedError],
  ])('maps a %i and never repeats the request', async (status, errorClass) => {
    const fake = device({ status });
    await expect(loggedInClient(fake).system.bootstrapEpa({ att: { seed: SEED, epoch: 0 } })).rejects.toThrow(errorClass);
    expect(fake.requestsTo('POST', '/api/system/config')).toHaveLength(1);
  });

  // verifies: REQ-SYS-042, REQ-API-009
  it('keeps the seed and the private key off every error object (validation and device errors)', async () => {
    const secrets = [b64(SEED), b64(PKEY), b64(SEED).slice(0, 16), b64(PKEY).slice(0, 16)];
    const errors: unknown[] = [];
    for (const status of [400, 406, 409, 500]) {
      const fake = device({ status, body: { echo: { seed: b64(SEED), pkey: b64(PKEY) } } });
      errors.push(await loggedInClient(fake).system.bootstrapEpa({ tls: { pkey: PKEY, crt: CRT }, att: { seed: SEED, epoch: 0 } }).catch((e: unknown) => e));
    }
    const short = device({ status: 200 });
    errors.push(await loggedInClient(short).system.bootstrapEpa({ tls: { pkey: PKEY, crt: CRT }, att: { seed: SEED.subarray(1), epoch: 0 } }).catch((e: unknown) => e));
    errors.push(await loggedInClient(short).system.bootstrapEpa({ tls: { pkey: new Uint8Array(200).fill(7), crt: CRT }, att: { seed: SEED, epoch: 0 } }).catch((e: unknown) => e));
    for (const error of errors) {
      expect(error).toBeInstanceOf(HemError);
      const e = error as HemError;
      expect(e.body).toBeUndefined();
      expect(e.bodyText).toBeUndefined();
      expect(e.cause).toBeUndefined();
      const text = `${e.message} ${JSON.stringify(e)} ${String(e.stack)}`;
      for (const secret of secrets) expect(text).not.toContain(secret);
    }
  });

  // verifies: REQ-SYS-042
  it('refuses a device that reports mass storage (a PPA) before sending: its bootstrap is the TLS bundle', async () => {
    const fake = device({ status: 200 }, { ...EPA_FRESH, storage: ['8388607:ro', '234364924:-'] });
    const error = await loggedInClient(fake).system.bootstrapEpa({ att: { seed: SEED, epoch: 0 } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as Error).message).toContain('system.importTls');
    expect(fake.requestsTo('POST', '/api/system/config')).toHaveLength(0);
  });

  // verifies: REQ-SYS-042, REQ-NET-003
  it('works on an http: client — an EPA that is not initialised serves plain HTTP', async () => {
    const fake = device({ status: 200 });
    await loggedInClient(fake, { url: 'http://192.168.7.1' }).system.bootstrapEpa({ tls: { pkey: PKEY, crt: CRT } });
    expect(fake.requests.every((r) => r.url.protocol === 'http:')).toBe(true);
  });
});
