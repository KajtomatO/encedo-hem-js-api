// Config write (M3): general settings, CSR generation and TLS import on one
// endpoint; the dangerous fields are refused; works on a fresh device and over
// plain HTTP.
import { describe, expect, it } from 'vitest';
import { HemBadRequestError, HemOperationFailedError, HemProtocolError, HemValidationError, TLS_BUNDLE_KEY_LENGTH } from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

const STATUS = { ctx: 0, uptime: 1, temp: 30, fls_state: 0 };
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
      storageMode: 1,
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
      storage_mode: 1,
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

describe('system.generateCsr', () => {
  // verifies: REQ-SYS-015
  it('posts {gen_csr: true} and nothing else, and returns the CSR with the attestation token when present', async () => {
    const fake = configDevice({ body: { updated: false, csr: '-----BEGIN CERTIFICATE REQUEST-----', genuine: 'tok' } });
    expect(await loggedInClient(fake).system.generateCsr()).toEqual({ csr: '-----BEGIN CERTIFICATE REQUEST-----', genuine: 'tok' });
    expect(loginScopes(fake)).toEqual(['system:config']);
    expect(fake.requestsTo('POST', '/api/system/config')[0]?.json()).toEqual({ gen_csr: true });
  });

  // verifies: REQ-SYS-015
  it('leaves genuine out when the device does not send it', async () => {
    const fake = configDevice({ body: { updated: false, csr: 'PEM' } });
    expect(await loggedInClient(fake).system.generateCsr()).toEqual({ csr: 'PEM' });
  });

  // verifies: REQ-SYS-015
  it('raises HemProtocolError when the 200 carries no csr', async () => {
    const fake = configDevice({ body: { updated: false } });
    const error = await loggedInClient(fake).system.generateCsr().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as HemProtocolError).message).toContain('csr');
  });

  // verifies: REQ-SYS-015
  it('takes no parameters: TLS material cannot be combined with the request', () => {
    const fake = configDevice({ body: { updated: false, csr: 'PEM' } });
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
  it('reports rebootRequired: false on the empty reply of a factory-fresh device, sent without a token', async () => {
    const fake = loginDevice().always('GET', '/api/system/status', { body: { ...STATUS, inited: false } }).on('POST', '/api/system/config', { status: 200 });
    expect(await loggedInClient(fake).system.importTls({ crt: Uint8Array.from([1]) })).toEqual({ rebootRequired: false });
    expect(loginScopes(fake)).toEqual([]);
    expect(fake.requestsTo('POST', '/api/system/config')[0]?.headers['authorization']).toBeUndefined();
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

  it('exports the bundle key length', () => {
    expect(TLS_BUNDLE_KEY_LENGTH).toBe(113);
    expect(KEY).toHaveLength(113);
  });
});
