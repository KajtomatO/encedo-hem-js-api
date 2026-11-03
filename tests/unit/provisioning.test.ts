// Provisioning (M3): the init challenge and the one-shot provision call with
// its master-signed JWT, verified by recomputation.
import { describe, expect, it } from 'vitest';
import { EJWT_HEADER, deriveLoginKey } from '../../src/auth/ejwt.js';
import { base64ToBytes, bytesToBase64, bytesToBase64Url } from '../../src/codec/base64.js';
import { hmacSha256, x25519 } from '../../src/crypto/webcrypto.js';
import { contextOf } from '../../src/client.js';
import { HemBadRequestError, HemForbiddenError, HemOperationFailedError, HemProtocolError, HemUnauthenticatedError, HemValidationError, type ProvisionParams } from '../../src/index.js';
import { loggedInClient, loginScopes } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';
import { claimsOf, fakeToken, vectorChallenge } from '../support/login.js';
import { loginVector as v } from '../support/vectors.js';

const CHALLENGE = { exp: v.iat + 60, spk: v.spk, jti: v.jti, genuine: 'gen-token', eid: v.eid };
const TOKEN = fakeToken({ sub: 'U', scope: 'system:config', exp: v.iat + 28800 });
const CONFIG = { user: 'owner', email: 'o@example.com', hostname: 'my.ence.do', origin: '*', trustedTime: true, trustedBackend: false, allowKeysearch: true };
const PARAMS: ProvisionParams = { userPassphrase: v.passphrase, masterPassphrase: 'master words here', config: CONFIG };

/** A factory-fresh device with no passphrase configured on the client. */
function freshClient(fake: FakeFetch): ReturnType<typeof loggedInClient> {
  return loggedInClient(fake, { passphrase: undefined });
}

describe('auth.initChallenge', () => {
  // verifies: REQ-AUTH-021, REQ-AUTH-012
  it('sends GET /api/auth/init without Authorization and returns exp, spk, jti, genuine and eid', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/init', { body: { ...CHALLENGE, extra: 1 } });
    expect(await freshClient(fake).auth.initChallenge()).toEqual(CHALLENGE);
    expect(fake.last.url.href).toBe('https://my.ence.do/api/auth/init');
    expect(fake.last.headers).toEqual({});
  });

  // verifies: REQ-AUTH-021
  it('carries no token even when tokens are cached', async () => {
    const fake = new FakeFetch().always('GET', '/api/auth/token', { body: vectorChallenge }).always('POST', '/api/auth/token', { body: { token: TOKEN } }).on('GET', '/api/auth/init', { body: CHALLENGE });
    const client = loggedInClient(fake);
    await client.auth.login('system:config');
    await client.auth.initChallenge();
    expect(fake.last.headers['authorization']).toBeUndefined();
  });

  // verifies: REQ-AUTH-021
  it('maps a 406 (already initialised) to HemOperationFailedError', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/init', { status: 406 });
    await expect(freshClient(fake).auth.initChallenge()).rejects.toThrow(HemOperationFailedError);
  });

  // verifies: REQ-AUTH-021
  it('maps a 403 (clock not set) to HemForbiddenError that says a check-in is needed', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/init', { status: 403 });
    const error = await freshClient(fake).auth.initChallenge().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemForbiddenError);
    expect((error as HemForbiddenError).message).toContain('check-in');
    expect(fake.requests).toHaveLength(1);
  });

  // verifies: REQ-AUTH-021, REQ-API-006
  it.each(['exp', 'spk', 'jti', 'genuine', 'eid'])('raises HemProtocolError when %s is missing', async (field) => {
    const body: Record<string, unknown> = { ...CHALLENGE };
    delete body[field];
    const fake = new FakeFetch().on('GET', '/api/auth/init', { body });
    await expect(freshClient(fake).auth.initChallenge()).rejects.toThrow(HemProtocolError);
  });
});

describe('auth.provision', () => {
  const device = (): FakeFetch =>
    new FakeFetch().on('GET', '/api/auth/init', { body: CHALLENGE }).on('POST', '/api/auth/init', { body: { instanceid: 'uuid-1', token: TOKEN, reboot_required: true, csr: 'PEM', genuine: 'g' } });

  // verifies: REQ-AUTH-022
  it('fetches the challenge, then posts {init} without Authorization, and returns the result without the token', async () => {
    const fake = device();
    const result = await freshClient(fake).auth.provision(PARAMS);
    expect(result).toEqual({ instanceid: 'uuid-1', rebootRequired: true, csr: 'PEM', genuine: 'g' });
    expect(fake.requests.map((r) => `${r.method} ${r.path}`)).toEqual(['GET /api/auth/init', 'POST /api/auth/init']);
    const post = fake.requests[1];
    expect(post?.headers).toEqual({ 'content-type': 'application/json' });
    expect(Object.keys(post?.json() as object)).toEqual(['init']);
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });

  // verifies: REQ-AUTH-022, REQ-AUTH-003
  it('signs the JWT with the master key over the claims jti, aud, exp, iat, iss, cfg, with both public keys in cfg', async () => {
    const fake = device();
    await freshClient(fake).auth.provision({ ...PARAMS, config: { ...CONFIG, ctx: 3, generateCsr: true, storage: { ip: '192.168.7.1/24', storageMode: 1, storageDisk0Size: 2048, dnsd: true } } });
    const jwt = (fake.requests[1]?.json() as { init: string }).init;
    const [header, payload, tag] = jwt.split('.') as [string, string, string];
    expect(header).toBe(bytesToBase64Url(new TextEncoder().encode(EJWT_HEADER)));

    const userKey = await deriveLoginKey(v.passphrase, v.eid);
    const masterKey = await deriveLoginKey('master words here', v.eid);
    const claims = claimsOf(jwt);
    expect(Object.keys(claims)).toEqual(['jti', 'aud', 'exp', 'iat', 'iss', 'cfg']);
    expect(claims['jti']).toBe(v.jti);
    expect(claims['aud']).toBe(v.spk);
    expect(claims['exp']).toBe(v.iat + 60);
    expect(claims['iat']).toBe(v.iat);
    expect(claims['iss']).toBe(bytesToBase64(masterKey.publicKey));
    expect(claims['cfg']).toEqual({
      user: 'owner',
      hostname: 'my.ence.do',
      origin: '*',
      trusted_ts: true,
      trusted_backend: false,
      allow_keysearch: true,
      email: 'o@example.com',
      ip: '192.168.7.1/24',
      storage_mode: 1,
      storage_disk0size: 2048,
      dnsd: true,
      ctx: 3,
      gen_csr: true,
      masterkey: bytesToBase64(masterKey.publicKey),
      userkey: bytesToBase64(userKey.publicKey),
    });

    const secret = await x25519(masterKey.privateKey, base64ToBytes(v.spk));
    const expectedTag = bytesToBase64Url(await hmacSha256(secret, new TextEncoder().encode(`${header}.${payload}`)));
    expect(tag).toBe(expectedTag);
  });

  // verifies: REQ-AUTH-022
  it('caches the returned token under system:config: the next configuration call sends it without a login', async () => {
    const fake = device().on('GET', '/api/system/config', { status: 200, body: { iat: 1, uts: 2, devid: 'd', eid: 'AQ==', eid_sign: 'Ag==', user: 'u', email: 'e', hostname: 'h', dnsd: true, trusted_ts: true, trusted_backend: false, allow_keysearch: true, origin: '*', ctx: 0, ip: 'i', http_option_hsts: false, http_option_dosprot_mode: 0, spk: 'Aw==', nonce: 'BA==' } });
    const client = freshClient(fake);
    await client.auth.provision(PARAMS);
    expect(contextOf(client).tokens.has('system:config')).toBe(true);
    await client.system.config();
    expect(loginScopes(fake)).toEqual([]);
    expect(fake.last.headers['authorization']).toBe(`Bearer ${TOKEN}`);
  });

  // verifies: REQ-AUTH-022
  it('maps a 406 (already initialised) to HemOperationFailedError and never repeats the call', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/init', { body: CHALLENGE }).on('POST', '/api/auth/init', { status: 406 });
    await expect(freshClient(fake).auth.provision(PARAMS)).rejects.toThrow(HemOperationFailedError);
    expect(fake.requestsTo('POST', '/api/auth/init')).toHaveLength(1);
  });

  // verifies: REQ-AUTH-022
  it('does not retry a 401 (JWT rejected or nonce replay)', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/init', { body: CHALLENGE }).on('POST', '/api/auth/init', { status: 401 });
    await expect(freshClient(fake).auth.provision(PARAMS)).rejects.toThrow(HemUnauthenticatedError);
    expect(fake.requests).toHaveLength(2);
  });

  // verifies: REQ-AUTH-022, REQ-API-009
  it('keeps the response body out of its errors (the reply carries a token)', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/init', { body: CHALLENGE }).on('POST', '/api/auth/init', { status: 400, body: { detail: 'x' } });
    const error = await freshClient(fake).auth.provision(PARAMS).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemBadRequestError);
    expect((error as HemBadRequestError).body).toBeUndefined();
  });

  // verifies: REQ-AUTH-022, REQ-NET-003
  it('works on an http: client', async () => {
    const fake = device();
    await freshClient(fake).auth.provision(PARAMS);
    // loggedInClient's url is https; an http client:
    const plain = device();
    await loggedInClient(plain, { passphrase: undefined, url: 'http://192.168.7.1' }).auth.provision(PARAMS);
    expect(plain.requests.every((r) => r.url.protocol === 'http:')).toBe(true);
  });

  // verifies: REQ-AUTH-022, REQ-API-005
  it.each([
    [{ ...PARAMS, config: { ...CONFIG, user: undefined } }, 'config.user'],
    [{ ...PARAMS, config: { ...CONFIG, hostname: '' } }, 'config.hostname'],
    [{ ...PARAMS, config: { ...CONFIG, origin: undefined } }, 'config.origin'],
    [{ ...PARAMS, config: { ...CONFIG, trustedTime: 'yes' } }, 'config.trustedTime'],
    [{ ...PARAMS, config: { ...CONFIG, trustedBackend: undefined } }, 'config.trustedBackend'],
    [{ ...PARAMS, config: { ...CONFIG, allowKeysearch: 1 } }, 'config.allowKeysearch'],
    [{ ...PARAMS, config: { ...CONFIG, email: undefined } }, 'config.email'],
    [{ ...PARAMS, config: { ...CONFIG, storage: { ip: '1.2.3.4/24', storageMode: 1, storageDisk0Size: 1 } } }, 'config.storage.dnsd'],
    [{ ...PARAMS, config: { ...CONFIG, storage: { storageMode: 1, storageDisk0Size: 1, dnsd: true } } }, 'config.storage.ip'],
    [{ ...PARAMS, config: { ...CONFIG, generateCsr: 'yes' } }, 'config.generateCsr'],
    [{ ...PARAMS, config: undefined }, 'config'],
    [{ ...PARAMS, userPassphrase: 7 }, 'userPassphrase'],
  ])('refuses %j naming %s with zero fetch calls', async (params, parameter) => {
    const fake = device();
    const error = await freshClient(fake).auth.provision(params as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });
});
