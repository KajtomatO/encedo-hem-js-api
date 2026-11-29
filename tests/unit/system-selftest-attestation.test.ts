// Self-test, attestation material and the attestation-certificate write (M3;
// firmware 1.3.1: attestation on every build with any token, CSR as bytes,
// the provisioning write's 409 and size limits).
import { describe, expect, it } from 'vitest';
import {
  HemBadRequestError,
  HemDeviceError,
  HemDeviceStateError,
  HemNotFoundError,
  HemOperationFailedError,
  HemProtocolError,
  HemUnsupportedError,
  HemValidationError,
  MAX_ATTESTATION_CERTIFICATE_BYTES,
  MAX_PROVISIONING_GENUINE_LENGTH,
} from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

const STATUS = { ctx: 0, uptime: 1, temp: 30, fls_state: 0, cc_mode: 0 };
const FRESH = { ...STATUS, inited: false };
/** The reply example of OAS 1745-1770 without the optional members. */
const SELFTEST = {
  last_selftest_ts: 0,
  last_fls_state: 0,
  last_entropytest_ts: 1792922000,
  last_kat_ts: 1792922000,
  fls_state: 0,
  selftest_ts: 1792922400,
  cc_mode: 0,
  fls_raw: 0,
  repo_stats: { total: 12, deleted: 1, invalid: 0, fragmented: 0, freeslots: 240 },
};
const device = (): FakeFetch => loginDevice().always('GET', '/api/system/status', { body: STATUS });

describe('system.selftest', () => {
  // verifies: REQ-SYS-027, REQ-AUTH-005
  it('sends GET /api/system/selftest with exactly the scope system:config and maps every required field of 1.3.1', async () => {
    const fake = device().on('GET', '/api/system/selftest', { body: SELFTEST });
    expect(await loggedInClient(fake).system.selftest()).toEqual({
      flsState: 0,
      selftestTs: 1792922400,
      lastSelftestTs: 0,
      lastFlsState: 0,
      lastEntropytestTs: 1792922000,
      lastKatTs: 1792922000,
      ccMode: 0,
      flsRaw: 0,
      repoStats: { total: 12, deleted: 1, invalid: 0, fragmented: 0, freeslots: 240 },
    });
    expect(loginScopes(fake)).toEqual(['system:config']);
    const request = fake.requestsTo('GET', '/api/system/selftest')[0];
    expect(request?.url.href).toBe('https://my.ence.do/api/system/selftest');
    expect(Object.keys(request?.headers ?? {})).toEqual(['authorization']);
  });

  // verifies: REQ-SYS-027
  it('includes selftests, kat_busy and se_state when present (the full OAS example)', async () => {
    const body = { ...SELFTEST, cc_mode: 3, fls_raw: 2, selftests: { kat: false, trng: false, temp: true, integrity: true }, kat_busy: true, se_state: 0 };
    const fake = device().on('GET', '/api/system/selftest', { body });
    expect(await loggedInClient(fake).system.selftest()).toMatchObject({ ccMode: 3, flsRaw: 2, selftests: { kat: false, trng: false, temp: true, integrity: true }, katBusy: true, seState: 0 });
  });

  // verifies: REQ-SYS-027, REQ-API-006
  it('passes a partial selftests object as sent and refuses one that is not an object', async () => {
    const partial = device().on('GET', '/api/system/selftest', { body: { ...SELFTEST, selftests: { kat: true, future: 1 } } });
    expect((await loggedInClient(partial).system.selftest()).selftests).toEqual({ kat: true });
    const wrong = device().on('GET', '/api/system/selftest', { body: { ...SELFTEST, selftests: [true] } });
    await expect(loggedInClient(wrong).system.selftest()).rejects.toThrow(/"selftests"/);
  });

  // verifies: REQ-SYS-027, REQ-API-006
  it.each([
    'last_selftest_ts',
    'last_fls_state',
    'last_entropytest_ts',
    'last_kat_ts',
    'fls_state',
    'selftest_ts',
    'cc_mode',
    'fls_raw',
    'repo_stats',
    'repo_stats.freeslots',
  ])('raises HemProtocolError naming %s when it is missing', async (field) => {
    const body: Record<string, unknown> = { ...SELFTEST, repo_stats: { ...SELFTEST.repo_stats } };
    if (field.startsWith('repo_stats.')) delete (body['repo_stats'] as Record<string, unknown>)[field.slice(11)];
    else delete body[field];
    const fake = device().on('GET', '/api/system/selftest', { body });
    const error = await loggedInClient(fake).system.selftest().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toContain(`"${field.replace('repo_stats.', '')}"`);
  });

  // verifies: REQ-SYS-027
  it('raises HemDeviceStateError for a 409 (a run already in progress, or a busy device)', async () => {
    const fake = device().on('GET', '/api/system/selftest', { status: 409 });
    await expect(loggedInClient(fake).system.selftest()).rejects.toThrow(HemDeviceStateError);
  });

  // verifies: REQ-SYS-027, REQ-SYS-017
  it('goes without a token on a factory-fresh device', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: FRESH }).on('GET', '/api/system/selftest', { body: SELFTEST });
    await loggedInClient(fake).system.selftest();
    expect(loginScopes(fake)).toEqual([]);
    expect(fake.requestsTo('GET', '/api/system/selftest')[0]?.headers['authorization']).toBeUndefined();
  });
});

/** The nonce-less genuine token of the OAS 2639 example: <SKID>.<TS>.<SIG>, SIG raw r||s (OAS 2614-2619). */
const GENUINE = 'FgGbp8ddkg5JjxKlt36pUNHKKQQ=.MTc5NDU3NjI0MA==.ISxOI2KHwAzn8dhpKIgbE4WQwtbSG6VyxKd7qlP73skw0ebIgEl+NNOnfZbYyAJNfWIn0UioaJPvYjIhw0gmdQ==';

describe('system.attestation', () => {
  // verifies: REQ-SYS-018, REQ-API-004
  it('maps genuine, and csr, key and crt when present, all three as DER bytes', async () => {
    const fake = device().on('GET', '/api/system/config/attestation', { body: { genuine: GENUINE, csr: 'MAE=', key: 'AQI=', crt: 'AwQ=' } });
    expect(await loggedInClient(fake).system.attestation()).toEqual({ genuine: GENUINE, csr: Uint8Array.from([0x30, 1]), key: Uint8Array.from([1, 2]), crt: Uint8Array.from([3, 4]) });
    expect(fake.requestsTo('GET', '/api/system/config/attestation')[0]?.url.href).toBe('https://my.ence.do/api/system/config/attestation');
  });

  // verifies: REQ-SYS-018
  it('returns only genuine when the device sends nothing else (an EPA reply never has key)', async () => {
    const fake = device().on('GET', '/api/system/config/attestation', { body: { genuine: GENUINE } });
    expect(await loggedInClient(fake).system.attestation()).toEqual({ genuine: GENUINE });
  });

  // verifies: REQ-SYS-018, REQ-API-006
  it.each(['tok', 'a.b', 'a..c', '.b.c', 'a.b.', 'a.b.c.d', 'a-b.c.d', 'a b.c.d', ''])('raises HemProtocolError for a genuine %j without three non-empty base64 segments', async (genuine) => {
    const fake = device().on('GET', '/api/system/config/attestation', { body: { genuine } });
    const error = await loggedInClient(fake).system.attestation().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toContain('"genuine"');
  });

  // verifies: REQ-SYS-018, REQ-API-004
  it('raises HemProtocolError for a csr that is not base64 (PEM text)', async () => {
    const fake = device().on('GET', '/api/system/config/attestation', { body: { genuine: GENUINE, csr: '-----BEGIN CERTIFICATE REQUEST-----' } });
    await expect(loggedInClient(fake).system.attestation()).rejects.toThrow(HemProtocolError);
  });

  // verifies: REQ-SYS-018, REQ-API-003
  it('maps a 500 with a short non-JSON body to HemDeviceError with the body text', async () => {
    const fake = device().on('GET', '/api/system/config/attestation', { status: 500, body: 'atecc_2', headers: { 'content-type': 'application/json' } });
    const error = await loggedInClient(fake).system.attestation().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceError);
    expect((error as HemDeviceError).bodyText).toBe('atecc_2');
    expect((error as HemDeviceError).body).toBe('atecc_2');
  });

  // verifies: REQ-SYS-018, REQ-API-011
  it('is not a PPA-only operation: a 404 (a path suffix) is HemNotFoundError, not HemUnsupportedError', async () => {
    const fake = device().on('GET', '/api/system/config/attestation', { status: 404 });
    const error = await loggedInClient(fake).system.attestation().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemNotFoundError);
    expect(error).not.toBeInstanceOf(HemUnsupportedError);
  });

  // verifies: REQ-SYS-018
  it('raises HemDeviceStateError for the 409 of a busy device, a self-test failure state or an EPA without its attestation key', async () => {
    const fake = device().on('GET', '/api/system/config/attestation', { status: 409 });
    await expect(loggedInClient(fake).system.attestation()).rejects.toThrow(HemDeviceStateError);
  });

  // verifies: REQ-SYS-018, REQ-AUTH-030
  it('accepts any valid token: a cached token of another scope is reused without a login; with none it logs in for keymgmt:list', async () => {
    const fake = device().always('GET', '/api/system/config/attestation', { body: { genuine: GENUINE } });
    const client = loggedInClient(fake);
    await client.system.attestation();
    expect(loginScopes(fake)).toEqual(['keymgmt:list']);
    const other = device().always('GET', '/api/system/config/attestation', { body: { genuine: GENUINE } });
    const withToken = loggedInClient(other);
    await withToken.auth.login('logger:get');
    await withToken.system.attestation();
    expect(loginScopes(other)).toEqual(['logger:get']);
    const sent = other.requestsTo('GET', '/api/system/config/attestation')[0]?.headers['authorization'];
    expect(sent).toMatch(/^Bearer /);
  });

  // verifies: REQ-SYS-018, REQ-SYS-017
  it('goes without a token on a factory-fresh device', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: FRESH }).on('GET', '/api/system/config/attestation', { body: { genuine: GENUINE } });
    await loggedInClient(fake).system.attestation();
    expect(loginScopes(fake)).toEqual([]);
    expect(fake.requestsTo('GET', '/api/system/config/attestation')[0]?.headers['authorization']).toBeUndefined();
  });

  // verifies: REQ-SYS-018, REQ-NET-003
  it('works on an http: client', async () => {
    const fake = device().on('GET', '/api/system/config/attestation', { body: { genuine: GENUINE } });
    await loggedInClient(fake, { url: 'http://192.168.7.1' }).system.attestation();
    expect(fake.requestsTo('GET', '/api/system/config/attestation')[0]?.url.protocol).toBe('http:');
  });
});

describe('system.writeAttestationCertificate', () => {
  // verifies: REQ-SYS-019, REQ-AUTH-012
  it('posts {genuine, crt} without an Authorization header, also with tokens cached', async () => {
    const fake = device().on('POST', '/api/system/config/provisioning', { status: 200 });
    const client = loggedInClient(fake);
    await client.auth.login('system:config');
    await expect(client.system.writeAttestationCertificate({ genuine: 'tok', crt: Uint8Array.from([1, 2, 3]) })).resolves.toBeUndefined();
    const request = fake.requestsTo('POST', '/api/system/config/provisioning')[0];
    expect(request?.url.href).toBe('https://my.ence.do/api/system/config/provisioning');
    expect(Object.keys(request?.headers ?? {})).toEqual(['content-type']);
    expect(request?.json()).toEqual({ genuine: 'tok', crt: 'AQID' });
    expect(operationRequests(fake)).toHaveLength(1);
  });

  // verifies: REQ-SYS-019
  it.each([
    [409, HemDeviceStateError],
    [406, HemOperationFailedError],
    [400, HemBadRequestError],
    [500, HemDeviceError],
  ])('maps a %i and never repeats the request', async (status, errorClass) => {
    const fake = device().on('POST', '/api/system/config/provisioning', { status });
    await expect(loggedInClient(fake).system.writeAttestationCertificate({ genuine: 'tok', crt: Uint8Array.from([1]) })).rejects.toThrow(errorClass);
    expect(fake.requestsTo('POST', '/api/system/config/provisioning')).toHaveLength(1);
  });

  // verifies: REQ-SYS-019, REQ-API-011
  it('maps a 404 to HemUnsupportedError', async () => {
    const fake = device().on('POST', '/api/system/config/provisioning', { status: 404 });
    await expect(loggedInClient(fake).system.writeAttestationCertificate({ genuine: 'tok', crt: Uint8Array.from([1]) })).rejects.toThrow(HemUnsupportedError);
  });

  // verifies: REQ-SYS-019, REQ-API-005
  it.each([
    [{ genuine: '', crt: Uint8Array.from([1]) }, 'genuine'],
    [{ crt: Uint8Array.from([1]) }, 'genuine'],
    [{ genuine: 'tok', crt: 'PEM' }, 'crt'],
    [{ genuine: 'tok', crt: new Uint8Array(0) }, 'crt'],
    [undefined, 'certificate'],
  ])('refuses %j naming %s with zero fetch calls', async (certificate, parameter) => {
    const fake = device();
    const error = await loggedInClient(fake).system.writeAttestationCertificate(certificate as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-019
  it('refuses a genuine over 150 characters (a nonce-bound token) naming the nonce-less token, before sending; 150 are sent', async () => {
    expect(MAX_PROVISIONING_GENUINE_LENGTH).toBe(150);
    const fake = device().on('POST', '/api/system/config/provisioning', { status: 200 });
    const client = loggedInClient(fake);
    // A nonce-bound token is at least 166 characters: 43-character nonce, SKID, TS and SIG (OAS 2905-2907).
    const nonceBound = `${'n'.repeat(43)}.${GENUINE}`;
    for (const genuine of [nonceBound, 'g'.repeat(151)]) {
      const error = await client.system.writeAttestationCertificate({ genuine, crt: Uint8Array.from([1]) }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HemValidationError);
      expect((error as HemValidationError).parameter).toBe('genuine');
      expect((error as Error).message).toContain('nonce-less');
    }
    expect(fake.requests).toHaveLength(0);
    await client.system.writeAttestationCertificate({ genuine: 'g'.repeat(150), crt: Uint8Array.from([1]) });
    expect(fake.requestsTo('POST', '/api/system/config/provisioning')).toHaveLength(1);
  });

  // verifies: REQ-SYS-019
  it('refuses a certificate over 628 bytes naming the slot size, before sending; 628 bytes are sent', async () => {
    expect(MAX_ATTESTATION_CERTIFICATE_BYTES).toBe(628);
    const fake = device().on('POST', '/api/system/config/provisioning', { status: 200 });
    const client = loggedInClient(fake);
    const error = await client.system.writeAttestationCertificate({ genuine: GENUINE, crt: new Uint8Array(629) }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('crt');
    expect((error as Error).message).toContain('secure element slots');
    expect(fake.requests).toHaveLength(0);
    await client.system.writeAttestationCertificate({ genuine: GENUINE, crt: new Uint8Array(628) });
    expect(fake.requestsTo('POST', '/api/system/config/provisioning')).toHaveLength(1);
  });
});
