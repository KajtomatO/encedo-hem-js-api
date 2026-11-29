// TLS recovery (M3): the relay against canned cloud responses, and the
// operation with in-memory fakes — the bundle reaches the device verbatim.
import { describe, expect, it } from 'vitest';
import { ENCEDO_TLS_REGISTER_URL, EncedoTlsRecoveryRelay, HemDeviceStateError, HemNotFoundError, HemProtocolError, HemRelayError, HemUnsupportedError, type TlsRecoveryRelay } from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes } from '../support/device.js';
import { FakeFetch, type ReplySpec } from '../support/fake-fetch.js';

const STATUS = { ctx: 0, uptime: 1, temp: 30, fls_state: 0, cc_mode: 0 };
const BUNDLE = { emp: 'ZW1w', key: 'aXY=.Y2lwaGVy', crt: 'Y3J0', zzz: 'kept', nested: { a: 1 } };
/** A nonce-less genuine token whose SIG is raw r||s (OAS 2614-2619, the example of OAS 2639). */
const GENUINE = 'FgGbp8ddkg5JjxKlt36pUNHKKQQ=.MTc5NDU3NjI0MA==.ISxOI2KHwAzn8dhpKIgbE4WQwtbSG6VyxKd7qlP73skw0ebIgEl+NNOnfZbYyAJNfWIn0UioaJPvYjIhw0gmdQ==';
const VERSION = (hwv: string): { body: Record<string, unknown> } => ({ body: { hwv, fwv: 'Encedo nGINE FW v1.3.1', fwk: 'AQI=', fws: 'AwQ=' } });

describe('EncedoTlsRecoveryRelay', () => {
  // verifies: REQ-SYS-032
  it('posts {genuine} to the default register endpoint and returns the bundle as received', async () => {
    const cloud = new FakeFetch().on('POST', '/domain/register/my', { body: BUNDLE });
    const relay = new EncedoTlsRecoveryRelay({ fetch: cloud.fetch });
    expect(await relay.obtainBundle('gen-token')).toEqual(BUNDLE);
    expect(cloud.last.url.href).toBe(ENCEDO_TLS_REGISTER_URL);
    expect(cloud.last.headers).toEqual({ 'content-type': 'application/json' });
    expect(cloud.last.json()).toEqual({ genuine: 'gen-token' });
  });

  // verifies: REQ-SYS-032
  it('uses a configured register endpoint', async () => {
    const cloud = new FakeFetch().on('POST', '/register/custom', { body: BUNDLE });
    await new EncedoTlsRecoveryRelay({ fetch: cloud.fetch, url: 'https://pki.example/register/custom' }).obtainBundle('g');
    expect(cloud.last.url.href).toBe('https://pki.example/register/custom');
  });

  // verifies: REQ-SYS-032
  const bad: [ReplySpec, string][] = [
    [{ status: 200, body: { emp: 'x' } }, 'no crt'],
    [{ status: 200, body: 'not json' }, 'text body'],
    [{ status: 200, body: [1, 2] }, 'an array'],
    [{ status: 403, body: { error: 'unknown device' } }, 'an error status'],
    [{ status: 500 }, 'a server error'],
  ];
  it.each(bad)('raises HemRelayError on %j (%s)', async (reply) => {
    const cloud = new FakeFetch().on('POST', '/domain/register/my', reply);
    const error = await new EncedoTlsRecoveryRelay({ fetch: cloud.fetch }).obtainBundle('g').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemRelayError);
    expect((error as HemRelayError).status).toBe(reply.status);
  });
});

describe('system.recoverTls', () => {
  /** A relay that records what it was given. */
  function memoryRelay(bundle: Record<string, unknown> = BUNDLE): TlsRecoveryRelay & { tokens: string[] } {
    const tokens: string[] = [];
    return {
      tokens,
      obtainBundle: (genuine) => {
        tokens.push(genuine);
        return Promise.resolve(bundle as TlsRecoveryRelay extends { obtainBundle(g: string): Promise<infer B> } ? B : never);
      },
    };
  }
  const device = (hwv = 'PPA rev 2.2'): FakeFetch =>
    loginDevice()
      .always('GET', '/api/system/status', { body: STATUS })
      .always('GET', '/api/system/version', VERSION(hwv))
      .on('GET', '/api/system/config/attestation', { body: { genuine: GENUINE, crt: 'MAA=' } })
      .on('POST', '/api/system/config', { body: { updated: true, reboot_required: true } });

  // verifies: REQ-SYS-032, REQ-AUTH-005
  it('runs version → attestation → relay → config write with the bundle verbatim and one token, and reports rebootRequired', async () => {
    const relay = memoryRelay();
    const fake = device();
    expect(await loggedInClient(fake, { tlsRecoveryRelay: relay }).system.recoverTls()).toEqual({ rebootRequired: true });
    // The 1.3.1 token (raw r||s SIG) reaches the relay as the device sent it.
    expect(relay.tokens).toEqual([GENUINE]);
    const calls = fake.requests.filter((r) => r.path !== '/api/auth/token' && r.path !== '/api/system/status').map((r) => `${r.method} ${r.path}`);
    expect(calls).toEqual(['GET /api/system/version', 'GET /api/system/config/attestation', 'POST /api/system/config']);
    const write = fake.requestsTo('POST', '/api/system/config')[0];
    expect(write?.text()).toBe(JSON.stringify({ tls: BUNDLE }));
    // One login: the attestation, which takes any token, runs under the write's scope.
    expect(loginScopes(fake)).toEqual(['system:config']);
    expect(fake.requestsTo('GET', '/api/system/config/attestation')[0]?.headers['authorization']).toBe(write?.headers['authorization']);
  });

  // verifies: REQ-SYS-032
  it.each(['EPA rev 1.0 @3', 'EPA rev 2.0 @0'])('raises HemUnsupportedError on an EPA build (hwv %j) with no attestation, no relay request and no configuration write', async (hwv) => {
    const relay = memoryRelay();
    const fake = device(hwv);
    const error = await loggedInClient(fake, { tlsRecoveryRelay: relay }).system.recoverTls().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as Error).message).toContain('EPA');
    expect(relay.tokens).toEqual([]);
    expect(fake.requestsTo('GET', '/api/system/config/attestation')).toHaveLength(0);
    expect(fake.requestsTo('POST', '/api/system/config')).toHaveLength(0);
    expect(loginScopes(fake)).toEqual([]);
  });

  // verifies: REQ-SYS-032
  it.each(['PPA rev 2.2', 'devboard'])('runs on a PPA build (hwv %j)', async (hwv) => {
    expect(await loggedInClient(device(hwv), { tlsRecoveryRelay: memoryRelay() }).system.recoverTls()).toEqual({ rebootRequired: true });
  });

  // verifies: REQ-SYS-032, REQ-SYS-018
  it('refuses an attestation token without its three segments before the relay sees it', async () => {
    const relay = memoryRelay();
    const fake = loginDevice().always('GET', '/api/system/status', { body: STATUS }).always('GET', '/api/system/version', VERSION('PPA rev 2.2')).on('GET', '/api/system/config/attestation', { body: { genuine: 'gen-token' } });
    await expect(loggedInClient(fake, { tlsRecoveryRelay: relay }).system.recoverTls()).rejects.toThrow(HemProtocolError);
    expect(relay.tokens).toEqual([]);
  });

  // verifies: REQ-SYS-032, REQ-SYS-014
  it('sends the write without a token on a PPA that is not initialised (the bootstrap) and maps its 409 (already accepted since power-up)', async () => {
    const fresh = { body: { ...STATUS, inited: false } };
    const fake = loginDevice().always('GET', '/api/system/status', fresh).always('GET', '/api/system/version', VERSION('PPA rev 2.2')).on('GET', '/api/system/config/attestation', { body: { genuine: GENUINE } }).on('POST', '/api/system/config', { status: 409 });
    await expect(loggedInClient(fake, { tlsRecoveryRelay: memoryRelay() }).system.recoverTls()).rejects.toThrow(HemDeviceStateError);
    expect(loginScopes(fake)).toEqual([]);
    expect(fake.requestsTo('POST', '/api/system/config')[0]?.headers['authorization']).toBeUndefined();
  });

  // verifies: REQ-SYS-032, REQ-NET-003
  it('works on an http: client — the state a device without TLS material is in', async () => {
    const fake = device();
    expect(await loggedInClient(fake, { tlsRecoveryRelay: memoryRelay(), url: 'http://192.168.7.1' }).system.recoverTls()).toEqual({ rebootRequired: true });
    expect(fake.requests.every((r) => r.url.protocol === 'http:')).toBe(true);
  });

  // verifies: REQ-SYS-032
  it('reports rebootRequired: false on an empty reply and does not reboot by itself', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: STATUS }).always('GET', '/api/system/version', VERSION('PPA rev 2.2')).on('GET', '/api/system/config/attestation', { body: { genuine: GENUINE } }).on('POST', '/api/system/config', { status: 200 });
    expect(await loggedInClient(fake, { tlsRecoveryRelay: memoryRelay() }).system.recoverTls()).toEqual({ rebootRequired: false });
    expect(fake.requestsTo('GET', '/api/system/reboot')).toHaveLength(0);
  });

  // verifies: REQ-SYS-032
  it('raises HemUnsupportedError without a relay, before any request', async () => {
    const fake = device();
    await expect(loggedInClient(fake, { tlsRecoveryRelay: null }).system.recoverTls()).rejects.toThrow(HemUnsupportedError);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-032
  it('wraps a failing relay in HemRelayError naming the leg and writes nothing to the device', async () => {
    const relay: TlsRecoveryRelay = { obtainBundle: () => Promise.reject(new Error('cloud down')) };
    const fake = device();
    const error = await loggedInClient(fake, { tlsRecoveryRelay: relay }).system.recoverTls().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemRelayError);
    expect((error as HemRelayError).operation).toBe('relay.tlsRecovery');
    expect(fake.requestsTo('POST', '/api/system/config')).toHaveLength(0);
  });

  // verifies: REQ-SYS-032
  it('refuses a relay reply without crt as HemRelayError', async () => {
    const fake = device();
    await expect(loggedInClient(fake, { tlsRecoveryRelay: memoryRelay({ emp: 'x' }) }).system.recoverTls()).rejects.toThrow(HemRelayError);
    expect(fake.requestsTo('POST', '/api/system/config')).toHaveLength(0);
  });

  // verifies: REQ-SYS-032, REQ-API-011
  it('passes a 404 of the attestation on as HemNotFoundError: attestation exists on every 1.3.1 build', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: STATUS }).always('GET', '/api/system/version', VERSION('PPA rev 2.2')).on('GET', '/api/system/config/attestation', { status: 404 });
    await expect(loggedInClient(fake, { tlsRecoveryRelay: memoryRelay() }).system.recoverTls()).rejects.toThrow(HemNotFoundError);
  });
});
