// Self-test, attestation material and the attestation-certificate write (M3).
import { describe, expect, it } from 'vitest';
import { HemDeviceError, HemDeviceStateError, HemForbiddenError, HemOperationFailedError, HemProtocolError, HemUnsupportedError, HemValidationError } from '../../src/index.js';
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

describe('system.attestation', () => {
  // verifies: REQ-SYS-018, REQ-API-004
  it('maps genuine, and csr, key and crt when present, with key material as bytes', async () => {
    const fake = device().on('GET', '/api/system/config/attestation', { body: { genuine: 'tok', csr: 'PEM', key: 'AQI=', crt: 'AwQ=' } });
    expect(await loggedInClient(fake).system.attestation()).toEqual({ genuine: 'tok', csr: 'PEM', key: Uint8Array.from([1, 2]), crt: Uint8Array.from([3, 4]) });
    expect(loginScopes(fake)).toEqual(['system:config']);
    expect(fake.requestsTo('GET', '/api/system/config/attestation')[0]?.url.href).toBe('https://my.ence.do/api/system/config/attestation');
  });

  // verifies: REQ-SYS-018
  it('returns only genuine when the device sends nothing else', async () => {
    const fake = device().on('GET', '/api/system/config/attestation', { body: { genuine: 'tok' } });
    expect(await loggedInClient(fake).system.attestation()).toEqual({ genuine: 'tok' });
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
  it('maps a 404 to HemUnsupportedError: the operation needs mass-storage hardware', async () => {
    const fake = device().on('GET', '/api/system/config/attestation', { status: 404 });
    const error = await loggedInClient(fake).system.attestation().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as HemUnsupportedError).message).toContain('mass-storage');
  });

  // verifies: REQ-SYS-018, REQ-SYS-017
  it('goes without a token on a factory-fresh device', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: FRESH }).on('GET', '/api/system/config/attestation', { body: { genuine: 'tok' } });
    await loggedInClient(fake).system.attestation();
    expect(loginScopes(fake)).toEqual([]);
    expect(fake.requestsTo('GET', '/api/system/config/attestation')[0]?.headers['authorization']).toBeUndefined();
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
    [403, HemForbiddenError],
    [406, HemOperationFailedError],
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
});
