// Config write (M3): general settings, CSR generation and TLS import on one
// endpoint; the dangerous fields are refused; works on a fresh device and over
// plain HTTP.
import { describe, expect, it } from 'vitest';
import { HemBadRequestError, HemDeviceStateError, HemOperationFailedError, HemProtocolError, HemUnsupportedError, HemValidationError, TLS_BUNDLE_KEY_LENGTH } from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

const STATUS = { ctx: 0, uptime: 1, temp: 30, fls_state: 0, cc_mode: 0 };
/** The status member only a PPA reports (OAS 10049-10062). */
const PPA = { storage: ['1000:rw', '0:-'] };
const configDevice = (reply: Parameters<FakeFetch['on']>[2]): FakeFetch =>
  loginDevice().always('GET', '/api/system/status', { body: STATUS }).on('POST', '/api/system/config', reply);
/** A canonical bundle key: base64 of a 16-byte IV, `.`, base64 of a 64-byte ciphertext (OAS 10440-10447). */
const KEY = `${'A'.repeat(21)}Q==.${'B'.repeat(84)}BA==`;

describe('system.updateConfig', () => {
  // verifies: REQ-SYS-012, REQ-AUTH-005
  it('posts only the given settings under their wire names with scope system:config', async () => {
    const fake = configDevice({ body: { updated: true } });
    const result = await loggedInClient(fake).system.updateConfig({
      user: 'owner',
      email: 'o@example.com',
      origin: 'https://app.example.com',
      trustedTime: true,
      trustedBackend: false,
      allowKeysearch: true,
      ctx: 7,
      hsts: true,
      dosProtectionMode: 2,
      dnsd: false,
      storageMode: 81,
      storageDisk0Size: 4096,
    });
    expect(result).toEqual({ updated: true });
    expect(loginScopes(fake)).toEqual(['system:config']);
    const request = fake.requestsTo('POST', '/api/system/config')[0];
    expect(request?.url.href).toBe('https://my.ence.do/api/system/config');
    expect(request?.headers['content-type']).toBe('application/json');
    expect(request?.json()).toEqual({
      user: 'owner',
      email: 'o@example.com',
      origin: 'https://app.example.com',
      trusted_ts: true,
      trusted_backend: false,
      allow_keysearch: true,
      ctx: 7,
      http_option_hsts: true,
      http_option_dosprot_mode: 2,
      dnsd: false,
      storage_mode: 81,
      storage_disk0size: 4096,
    });
  });

  // verifies: REQ-SYS-012
  it('sends a single setting alone and reports reboot_required when present', async () => {
    const fake = configDevice({ body: { updated: true, reboot_required: true } });
    expect(await loggedInClient(fake).system.updateConfig({ origin: '*' })).toEqual({ updated: true, rebootRequired: true });
    expect(fake.requestsTo('POST', '/api/system/config')[0]?.json()).toEqual({ origin: '*' });
  });

  // verifies: REQ-API-012, REQ-SYS-012
  it.each([
    [{ wipeout: true }, 'wipeout'],
    [{ origin: '*', wipeout: true }, 'wipeout'],
    [{ userkey: 'AQ==', userkey_hmac: 'AQ==', userkey_nonce: 'AQ==' }, 'userkey'],
    [{ tls: { crt: 'AQ==' } }, 'tls'],
    [{ gen_csr: true }, 'gen_csr'],
    [{ hostname: 'x' }, 'hostname'],
    [{ ip: '10.0.0.1/24' }, 'ip'],
    [{ trusted_ts: true }, 'trusted_ts'],
  ])('refuses %j naming %s with zero fetch calls', async (settings, parameter) => {
    const fake = configDevice({ body: { updated: true } });
    const error = await loggedInClient(fake).system.updateConfig(settings as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-012, REQ-API-005
  it.each([
    [{ user: 7 }, 'user'],
    [{ email: null }, 'email'],
    [{ trustedTime: 'yes' }, 'trustedTime'],
    [{ ctx: 1.5 }, 'ctx'],
    [{ ctx: -1 }, 'ctx'],
    [{ storageDisk0Size: -1 }, 'storageDisk0Size'],
    ['origin=*', 'settings'],
  ])('checks the type of %j (%s)', async (settings, parameter) => {
    const fake = configDevice({ body: { updated: true } });
    const error = await loggedInClient(fake).system.updateConfig(settings as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-012, REQ-API-005
  it.each<[Record<string, unknown>, boolean]>([
    // user and email: 1..63 printable ASCII (OAS 10561-10570)
    [{ user: 'u'.repeat(63) }, true],
    [{ user: 'u'.repeat(64) }, false],
    [{ user: '' }, false],
    [{ user: 'tab\there' }, false],
    [{ user: 'é' }, false],
    [{ email: 'e'.repeat(63) }, true],
    [{ email: 'e'.repeat(64) }, false],
    [{ email: 'line\nbreak' }, false],
    // origin: 1..127 printable ASCII (OAS 10571-10579)
    [{ origin: 'o'.repeat(127) }, true],
    [{ origin: 'o'.repeat(128) }, false],
    [{ origin: '' }, false],
    // ctx: stored as uint32, but the JSON parser clamps beyond int32 (OAS 10589-10594)
    [{ ctx: 0 }, true],
    [{ ctx: 2_147_483_647 }, true],
    [{ ctx: 2_147_483_648 }, false],
    [{ ctx: 4_294_967_295 }, false],
    [{ ctx: -1 }, false],
    // DoS mode 0..4 (OAS 10598-10604)
    [{ dosProtectionMode: 0 }, true],
    [{ dosProtectionMode: 4 }, true],
    [{ dosProtectionMode: 5 }, false],
    [{ dosProtectionMode: -1 }, false],
    // storage_mode: one of six (OAS 10643-10650)
    ...[80, 81, 83, 160, 161, 163].map((storageMode): [Record<string, unknown>, boolean] => [{ storageMode }, true]),
    [{ storageMode: 0 }, false],
    [{ storageMode: 82 }, false],
    [{ storageMode: 0xa2 }, false],
    [{ storageMode: '81' }, false],
    // storage_disk0size: at least 1 (OAS 10651-10657)
    [{ storageDisk0Size: 1 }, true],
    [{ storageDisk0Size: 0 }, false],
  ])('checks %j before sending (accepted: %s)', async (settings, accepted) => {
    const fake = configDevice({ body: { updated: true } });
    const outcome = await loggedInClient(fake).system.updateConfig(settings as never).catch((e: unknown) => e);
    const name = Object.keys(settings)[0] as string;
    if (accepted) {
      expect(outcome).toEqual({ updated: true });
      expect(fake.requestsTo('POST', '/api/system/config')).toHaveLength(1);
    } else {
      expect(outcome).toBeInstanceOf(HemValidationError);
      expect((outcome as HemValidationError).parameter).toBe(name);
      expect(fake.requests).toHaveLength(0);
    }
  });

  // verifies: REQ-SYS-012, REQ-API-012
  it('refuses the device policy, which is set once at provisioning (OAS 2237-2241)', async () => {
    const fake = configDevice({ body: { updated: true } });
    const error = await loggedInClient(fake).system.updateConfig({ policy: [] } as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('policy');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-012, REQ-API-003
  it.each([
    [400, HemBadRequestError],
    [406, HemOperationFailedError],
    [409, HemDeviceStateError],
  ] as const)('exposes the {"updated":false} body of a %i on the error (OAS 2495-2536)', async (status, errorClass) => {
    const fake = configDevice({ status, body: { updated: false } });
    const error = await loggedInClient(fake).system.updateConfig({ user: 'owner' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(errorClass);
    expect((error as HemBadRequestError).body).toEqual({ updated: false });
  });

  // verifies: REQ-SYS-012
  it('returns updated true or false as the device says: a partial apply is not visible in the result (OAS 2257-2263)', async () => {
    const fake = configDevice({ body: { updated: true } });
    fake.on('POST', '/api/system/config', { body: { updated: false } });
    const client = loggedInClient(fake);
    expect(await client.system.updateConfig({ user: 'owner', origin: '*' })).toEqual({ updated: true });
    expect(await client.system.updateConfig({ user: 'owner' })).toEqual({ updated: false });
  });

  // verifies: REQ-SYS-012, REQ-API-003
  it('exposes the JSON body of a 400 on HemBadRequestError', async () => {
    const fake = configDevice({ status: 400, body: { updated: false } });
    const error = await loggedInClient(fake).system.updateConfig({ ctx: 1 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemBadRequestError);
    expect((error as HemBadRequestError).body).toEqual({ updated: false });
  });

  // verifies: REQ-SYS-012, REQ-API-006
  it('raises HemProtocolError when updated is missing from a 200', async () => {
    const fake = configDevice({ body: { reboot_required: true } });
    await expect(loggedInClient(fake).system.updateConfig({ ctx: 1 }).catch((e: unknown) => e)).resolves.toBeInstanceOf(HemProtocolError);
  });

  // verifies: REQ-SYS-012, REQ-SYS-017
  it('goes without a token on a factory-fresh device', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: { ...STATUS, inited: false } }).on('POST', '/api/system/config', { body: { updated: true } });
    await loggedInClient(fake).system.updateConfig({ origin: '*' });
    expect(loginScopes(fake)).toEqual([]);
    expect(fake.requestsTo('POST', '/api/system/config')[0]?.headers['authorization']).toBeUndefined();
  });

  // verifies: REQ-SYS-012
  it('maps a 406 to HemOperationFailedError', async () => {
    const fake = configDevice({ status: 406 });
    await expect(loggedInClient(fake).system.updateConfig({ ctx: 1 })).rejects.toThrow(HemOperationFailedError);
  });
});

/** The `gen_csr` reply example of OAS 2435-2440: a base64 DER PKCS#10 v1 CSR and a genuine token with a raw r||s SIG. */
const CSR_B64 =
  'MIIBcjCCARkCAQAwcDELMAkGA1UEBhMCVUsxFzAVBgNVBAoMDkVuY2VkbyBMaW1pdGVkMRIwEAYDVQQLDAlFbmNlZG9LZXkxEzARBgNVBAMMCm15LmVuY2UuZG8xHzAdBgkqhkiG9w0BCQEWEGpvaG5AZXhhbXBsZS5jb20wWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAATdihsvxaVmf6nWyYoCQUjZh5tJl0CXqrieC1cFZK76LMHqwIaJmTaD/ULYPvnmYpYvKPqyzkX5FGHnsOV3ifRAoEcwRQYJKoZIhvcNAQkOMTgwNjAVBgNVHREEDjAMggpteS5lbmNlLmRvMB0GA1UdDgQWBBQ/YiEnUuqPxXyR3+YhD/367scNVTAKBggqhkjOPQQDAgNHADBEAiA7HVQQpgJWC5KcCF918CZQtycLt7DlTpG2I2kePX3fdwIgD/hh1vTAioKQ3R8/8E/q3Y+6U+5kZ7Uu9czVm5pa68Y=';
const GENUINE = 'FgGbp8ddkg5JjxKlt36pUNHKKQQ=.MTc5NDU3NjI0MA==.ISxOI2KHwAzn8dhpKIgbE4WQwtbSG6VyxKd7qlP73skw0ebIgEl+NNOnfZbYyAJNfWIn0UioaJPvYjIhw0gmdQ==';
const fromB64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

describe('system.generateCsr', () => {
  // verifies: REQ-SYS-015, REQ-API-004
  it('posts {gen_csr: true} and nothing else, and returns the CSR as DER bytes with the attestation token when present', async () => {
    const fake = configDevice({ body: { csr: CSR_B64, genuine: GENUINE, updated: false } });
    const result = await loggedInClient(fake).system.generateCsr();
    expect(result).toEqual({ csr: fromB64(CSR_B64), genuine: GENUINE });
    // DER: an ASN.1 SEQUENCE, not PEM text (OAS 10693-10696).
    expect(result.csr).toBeInstanceOf(Uint8Array);
    expect(result.csr[0]).toBe(0x30);
    expect(loginScopes(fake)).toEqual(['system:config']);
    expect(fake.requestsTo('POST', '/api/system/config')[0]?.json()).toEqual({ gen_csr: true });
  });

  // verifies: REQ-SYS-015
  it('leaves genuine out when the device does not send it, and passes any genuine on unchanged', async () => {
    const fake = configDevice({ body: { updated: false, csr: 'MAA=' } });
    fake.on('POST', '/api/system/config', { body: { updated: false, csr: 'MAA=', genuine: 'not three segments' } });
    const client = loggedInClient(fake);
    expect(await client.system.generateCsr()).toEqual({ csr: Uint8Array.from([0x30, 0]) });
    expect(await client.system.generateCsr()).toEqual({ csr: Uint8Array.from([0x30, 0]), genuine: 'not three segments' });
  });

  // verifies: REQ-SYS-015
  it('raises HemProtocolError naming the cause when the 200 carries no csr', async () => {
    const fake = configDevice({ body: { updated: false } });
    const error = await loggedInClient(fake).system.generateCsr().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as HemProtocolError).message).toContain('"csr"');
    expect((error as HemProtocolError).message).toContain('no stored TLS key, or the CSR failed');
  });

  // verifies: REQ-SYS-015, REQ-API-004
  it('raises HemProtocolError for a csr that is not base64', async () => {
    const fake = configDevice({ body: { updated: false, csr: '-----BEGIN CERTIFICATE REQUEST-----' } });
    await expect(loggedInClient(fake).system.generateCsr()).rejects.toThrow(HemProtocolError);
  });

  // verifies: REQ-SYS-015
  it('takes no parameters: TLS material cannot be combined with the request', () => {
    const fake = configDevice({ body: { updated: false, csr: 'MAA=' } });
    const client = loggedInClient(fake);
    expect(client.system.generateCsr.length).toBeLessThanOrEqual(1);
  });
});

describe('system.importTls', () => {
  // verifies: REQ-SYS-014
  it('sends a certificate chain alone as {tls: {crt}}', async () => {
    const fake = configDevice({ body: { updated: true, reboot_required: true } });
    expect(await loggedInClient(fake).system.importTls({ crt: Uint8Array.from([1, 2, 3]) })).toEqual({ rebootRequired: true });
    expect(loginScopes(fake)).toEqual(['system:config']);
    expect(fake.requestsTo('POST', '/api/system/config')[0]?.json()).toEqual({ tls: { crt: 'AQID' } });
  });

  // verifies: REQ-SYS-014
  it('sends a full bundle as {tls: {emp, key, crt}}', async () => {
    const fake = configDevice({ body: { updated: true, reboot_required: true } });
    await loggedInClient(fake).system.importTls({ emp: Uint8Array.from([4]), key: KEY, crt: Uint8Array.from([1]) });
    expect(fake.requestsTo('POST', '/api/system/config')[0]?.json()).toEqual({ tls: { crt: 'AQ==', emp: 'BA==', key: KEY } });
  });

  // verifies: REQ-SYS-014
  it('reports rebootRequired: false on the empty reply of a factory-fresh PPA (the bootstrap bundle), sent without a token', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: { ...STATUS, ...PPA, inited: false } }).on('POST', '/api/system/config', { status: 200 });
    expect(await loggedInClient(fake).system.importTls({ emp: Uint8Array.from([4]), key: KEY, crt: Uint8Array.from([1]) })).toEqual({ rebootRequired: false });
    expect(loginScopes(fake)).toEqual([]);
    expect(fake.requestsTo('POST', '/api/system/config')[0]?.headers['authorization']).toBeUndefined();
  });

  // verifies: REQ-SYS-014
  it('refuses a certificate alone on a device that is not initialised (PPA or EPA) before sending: the bootstrap has no certificate-only mode', async () => {
    for (const build of [PPA, {}]) {
      const fake = loginDevice().always('GET', '/api/system/status', { body: { ...STATUS, ...build, inited: false } }).on('POST', '/api/system/config', { status: 200 });
      const error = await loggedInClient(fake).system.importTls({ crt: Uint8Array.from([1]) }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HemDeviceStateError);
      expect((error as Error).message).toContain('not initialised');
      expect((error as Error).message).toContain('system.bootstrapEpa');
      expect(fake.requestsTo('POST', '/api/system/config')).toHaveLength(0);
      expect(loginScopes(fake)).toEqual([]);
    }
  });

  // verifies: REQ-SYS-014
  it('refuses the bundle on an EPA that is not initialised (no storage in the status) before sending, pointing at bootstrapEpa', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: { ...STATUS, inited: false } }).on('POST', '/api/system/config', { status: 200 });
    const error = await loggedInClient(fake).system.importTls({ emp: Uint8Array.from([4]), key: KEY, crt: Uint8Array.from([1]) }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as Error).message).toContain('system.bootstrapEpa');
    expect(fake.requestsTo('POST', '/api/system/config')).toHaveLength(0);
  });

  // verifies: REQ-SYS-014
  it('sends both forms to an initialised device, whatever its build', async () => {
    for (const build of [PPA, {}]) {
      for (const material of [{ crt: Uint8Array.from([1]) }, { emp: Uint8Array.from([4]), key: KEY, crt: Uint8Array.from([1]) }]) {
        const fake = loginDevice().always('GET', '/api/system/status', { body: { ...STATUS, ...build } }).on('POST', '/api/system/config', { body: { updated: true, reboot_required: true } });
        expect(await loggedInClient(fake).system.importTls(material)).toEqual({ rebootRequired: true });
        expect(fake.requestsTo('POST', '/api/system/config')).toHaveLength(1);
      }
    }
  });

  // verifies: REQ-SYS-014, REQ-NET-003
  it('works on an http: client', async () => {
    const fake = configDevice({ body: { updated: true, reboot_required: true } });
    const client = loggedInClient(fake, { url: 'http://192.168.7.1' });
    expect(await client.system.importTls({ crt: Uint8Array.from([1]) })).toEqual({ rebootRequired: true });
    expect(fake.requestsTo('POST', '/api/system/config')[0]?.url.href).toBe('http://192.168.7.1/api/system/config');
  });

  // verifies: REQ-SYS-014, REQ-API-005, REQ-API-018
  it.each([
    [{ crt: Uint8Array.from([1]), emp: Uint8Array.from([1]) }, 'material'],
    [{ crt: Uint8Array.from([1]), key: KEY }, 'material'],
    [{ crt: Uint8Array.from([1]), emp: Uint8Array.from([1]), key: 'short' }, 'key'],
    [{ crt: Uint8Array.from([1]), emp: Uint8Array.from([1]), key: `${'A'.repeat(113)}` }, 'key'],
    [{ crt: Uint8Array.from([1]), emp: Uint8Array.from([1]), key: `${'A'.repeat(21)}R==${KEY.slice(24)}` }, 'key'],
    [{ crt: Uint8Array.from([1]), emp: Uint8Array.from([1]), key: `${KEY.slice(0, 109)}BB==` }, 'key'],
    [{ crt: Uint8Array.from([1]), emp: Uint8Array.from([1]), key: `${'A'.repeat(21)}Q==.${'-'.repeat(84)}BA==` }, 'key'],
    [{ crt: Uint8Array.from([1]), emp: Uint8Array.from([1]), key: `${'A'.repeat(24)}.${'B'.repeat(84)}BA==` }, 'key'],
    [{ crt: Uint8Array.from([1]), emp: Uint8Array.from([1]), key: `${'A'.repeat(21)}Q==.${'B'.repeat(40)}.${'B'.repeat(43)}BA==` }, 'key'],
    [{ crt: Uint8Array.from([1]), emp: Uint8Array.from([1]), key: `${'A'.repeat(21)}Q===${'B'.repeat(84)}BA==` }, 'key'],
    [{ crt: Uint8Array.from([1]), emp: new Uint8Array(0), key: KEY }, 'emp'],
    [{ crt: 'PEM' }, 'crt'],
    [{ crt: Uint8Array.from([1]), gen_csr: true }, 'gen_csr'],
    ['cert', 'material'],
  ])('refuses %j naming %s with zero fetch calls', async (material, parameter) => {
    const fake = configDevice({ body: { updated: true } });
    const error = await loggedInClient(fake).system.importTls(material as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-014, REQ-API-018
  it('refuses every bundle key outside the reference pattern ^[A-Za-z0-9+/]{22}==\\.[A-Za-z0-9+/=]{88}$ and every empty emp or crt, before sending', async () => {
    const pattern = /^[A-Za-z0-9+/]{22}==\.[A-Za-z0-9+/=]{88}$/;
    const bad = [
      '',
      KEY.slice(1),
      `${KEY}A`,
      KEY.replace('.', '-'),
      `${'A'.repeat(22)}=.=${'B'.repeat(87)}`,
      `${'A'.repeat(21)}Q==.${'B'.repeat(87)}`,
      `${'_'.repeat(21)}Q==.${'B'.repeat(84)}BA==`,
    ];
    for (const key of bad) {
      expect(pattern.test(key), key).toBe(false);
      const fake = configDevice({ body: { updated: true } });
      const error = await loggedInClient(fake).system.importTls({ emp: Uint8Array.from([4]), key, crt: Uint8Array.from([1]) }).catch((e: unknown) => e);
      expect(error, key).toBeInstanceOf(HemValidationError);
      expect(fake.requests).toHaveLength(0);
    }
    expect(pattern.test(KEY)).toBe(true);
    for (const material of [
      { emp: new Uint8Array(0), key: KEY, crt: Uint8Array.from([1]) },
      { emp: Uint8Array.from([4]), key: KEY, crt: new Uint8Array(0) },
      { crt: new Uint8Array(0) },
    ]) {
      const fake = configDevice({ body: { updated: true } });
      await expect(loggedInClient(fake).system.importTls(material)).rejects.toThrow(HemValidationError);
      expect(fake.requests).toHaveLength(0);
    }
  });

  // verifies: REQ-SYS-014
  it('refuses an emp over 128 bytes before sending, and sends one of 128', async () => {
    const fake = configDevice({ body: { updated: true, reboot_required: true } });
    const client = loggedInClient(fake);
    const error = await client.system.importTls({ emp: new Uint8Array(129), key: KEY, crt: Uint8Array.from([1]) }).catch((e: unknown) => e);
    expect((error as HemValidationError).parameter).toBe('emp');
    expect(fake.requests).toHaveLength(0);
    await client.system.importTls({ emp: new Uint8Array(128), key: KEY, crt: Uint8Array.from([1]) });
    expect(fake.requestsTo('POST', '/api/system/config')).toHaveLength(1);
  });

  // verifies: REQ-SYS-014, REQ-API-003
  it('maps the whole-request rejection (400, empty body) to HemBadRequestError and a second bootstrap since power-up (409) to HemDeviceStateError', async () => {
    const rejected = configDevice({ status: 400 });
    await expect(loggedInClient(rejected).system.importTls({ crt: Uint8Array.from([1]) })).rejects.toThrow(HemBadRequestError);
    const fresh = loginDevice().always('GET', '/api/system/status', { body: { ...STATUS, ...PPA, inited: false } }).on('POST', '/api/system/config', { status: 409 });
    await expect(loggedInClient(fresh).system.importTls({ emp: Uint8Array.from([4]), key: KEY, crt: Uint8Array.from([1]) })).rejects.toThrow(HemDeviceStateError);
    expect(fresh.requestsTo('POST', '/api/system/config')[0]?.headers['authorization']).toBeUndefined();
  });

  it('exports the bundle key length', () => {
    expect(TLS_BUNDLE_KEY_LENGTH).toBe(113);
    expect(KEY).toHaveLength(113);
  });
});
