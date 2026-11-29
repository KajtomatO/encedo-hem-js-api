// Provisioning (M3, reworked M4 for firmware 1.3.1): the init challenge and
// the one-shot provision call with its master-signed JWT, verified by
// recomputation; the 1.3.1 policy, limits, statuses and optional fields.
import { describe, expect, it } from 'vitest';
import { EJWT_HEADER, deriveLoginKey } from '../../src/auth/ejwt.js';
import { base64ToBytes, bytesToBase64, bytesToBase64Url } from '../../src/codec/base64.js';
import { hmacSha256, x25519 } from '../../src/crypto/webcrypto.js';
import { contextOf } from '../../src/client.js';
import {
  DEVICE_POLICY_NAMES,
  HemBadRequestError,
  HemDeviceError,
  HemDeviceStateError,
  HemForbiddenError,
  HemOperationFailedError,
  HemProtocolError,
  HemUnauthenticatedError,
  HemValidationError,
  STORAGE_MODES,
  type ProvisionParams,
} from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';
import { claimsOf, fakeToken, vectorChallenge } from '../support/login.js';
import { loginVector as v } from '../support/vectors.js';

const CHALLENGE = { exp: v.iat + 60, spk: v.spk, jti: v.jti, genuine: 'gen-token', eid: v.eid };
/** A CSR as the device sends it: base64 DER (OAS 9693-9697); the bytes are a stand-in, the library does not parse them. */
const CSR_DER = Uint8Array.from([0x30, 0x82, 0x01, 0x7c, 0x30, 0x82, 0x01, 0x21, 0x02, 0x01, 0x00]);
const CSR_B64 = bytesToBase64(CSR_DER);
const TOKEN = fakeToken({ sub: 'U', scope: 'system:config', exp: v.iat + 28800 });
const CONFIG = { user: 'owner', email: 'o@example.com', hostname: 'my.ence.do', origin: '*', trustedTime: true, trustedBackend: false, allowKeysearch: true };
/** A system/config reply as the device sends it. */
const CONFIG_REPLY = { iat: 1, uts: 2, eid: 'AQ==', eid_sign: 'Ag==', user: 'u', email: 'e', hostname: 'h', dnsd: true, trusted_ts: true, trusted_backend: false, allow_keysearch: true, policy: [], origin: '*', ctx: 0, ip: 'i', http_option_hsts: false, http_option_dosprot_mode: 0, spk: 'Aw==', nonce: 'BA==' };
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
  it('returns no genuine member when the device sends none (an EPA without attestation key), and passes an empty one on unchanged', async () => {
    const { genuine: _omitted, ...withoutGenuine } = CHALLENGE;
    const absent = new FakeFetch().on('GET', '/api/auth/init', { body: withoutGenuine });
    const result = await freshClient(absent).auth.initChallenge();
    expect(result).toEqual(withoutGenuine);
    expect('genuine' in result).toBe(false);
    const empty = new FakeFetch().on('GET', '/api/auth/init', { body: { ...CHALLENGE, genuine: '' } });
    expect((await freshClient(empty).auth.initChallenge()).genuine).toBe('');
  });

  // verifies: REQ-AUTH-021, REQ-API-002
  it('maps a 409 (already initialised, busy or self-test failure state) to HemDeviceStateError that says so', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/init', { status: 409 });
    const error = await freshClient(fake).auth.initChallenge().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as HemDeviceStateError).status).toBe(409);
    expect((error as HemDeviceStateError).message).toContain('already initialised, busy or in a self-test failure state');
    expect(fake.requests).toHaveLength(1);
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
  it.each(['exp', 'spk', 'jti', 'eid'])('raises HemProtocolError when %s is missing', async (field) => {
    const body: Record<string, unknown> = { ...CHALLENGE };
    delete body[field];
    const fake = new FakeFetch().on('GET', '/api/auth/init', { body });
    await expect(freshClient(fake).auth.initChallenge()).rejects.toThrow(HemProtocolError);
  });

  // verifies: REQ-AUTH-021, REQ-API-006
  it('raises HemProtocolError when genuine is present but not a string', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/init', { body: { ...CHALLENGE, genuine: 7 } });
    await expect(freshClient(fake).auth.initChallenge()).rejects.toThrow(HemProtocolError);
  });
});

describe('auth.provision', () => {
  const device = (): FakeFetch =>
    new FakeFetch().on('GET', '/api/auth/init', { body: CHALLENGE }).on('POST', '/api/auth/init', { body: { instanceid: 'uuid-1', token: TOKEN, reboot_required: true, csr: CSR_B64, genuine: 'g' } });

  // verifies: REQ-AUTH-022
  it('fetches the challenge, then posts {init} without Authorization, and returns the result without the token', async () => {
    const fake = device();
    const result = await freshClient(fake).auth.provision(PARAMS);
    expect(result).toEqual({ instanceid: 'uuid-1', tokenIssued: true, rebootRequired: true, csr: CSR_DER, genuine: 'g' });
    expect(result.csr).toBeInstanceOf(Uint8Array);
    expect(fake.requests.map((r) => `${r.method} ${r.path}`)).toEqual(['GET /api/auth/init', 'POST /api/auth/init']);
    const post = fake.requests[1];
    expect(post?.headers).toEqual({ 'content-type': 'application/json' });
    expect(Object.keys(post?.json() as object)).toEqual(['init']);
    expect(JSON.stringify(result)).not.toContain(TOKEN);
  });

  // verifies: REQ-AUTH-022, REQ-AUTH-003
  it('signs the JWT with the master key over the claims jti, aud, exp, iat, iss, cfg, with both public keys in cfg', async () => {
    const fake = device();
    await freshClient(fake).auth.provision({ ...PARAMS, config: { ...CONFIG, ctx: 3, generateCsr: true, storage: { ip: '192.168.7.1/24', storageMode: 81, storageDisk0Size: 2048, dnsd: true } } });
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
      storage_mode: 81,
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
    const fake = device().on('GET', '/api/system/config', { status: 200, body: CONFIG_REPLY });
    const client = freshClient(fake);
    await client.auth.provision(PARAMS);
    expect(contextOf(client).tokens.has('system:config')).toBe(true);
    await client.system.config();
    expect(loginScopes(fake)).toEqual([]);
    expect(fake.last.headers['authorization']).toBe(`Bearer ${TOKEN}`);
  });

  // verifies: REQ-AUTH-022
  it('resolves for a reply without token: tokenIssued false, nothing cached, the next call logs in', async () => {
    const fake = loginDevice()
      .on('GET', '/api/auth/init', { body: CHALLENGE })
      .on('POST', '/api/auth/init', { body: { instanceid: 'uuid-1' } })
      .on('GET', '/api/system/config', { status: 200, body: CONFIG_REPLY });
    const client = loggedInClient(fake);
    const result = await client.auth.provision(PARAMS);
    expect(result).toEqual({ instanceid: 'uuid-1', tokenIssued: false });
    expect(contextOf(client).tokens.has('system:config')).toBe(false);
    expect(fake.requestsTo('POST', '/api/auth/token')).toHaveLength(0);
    await client.system.config();
    expect(loginScopes(fake)).toEqual(['system:config']);
  });

  // verifies: REQ-AUTH-022, REQ-API-002
  it('maps a 409 of the submission to HemDeviceStateError (already initialised, busy or self-test failure state) and never repeats it', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/init', { body: CHALLENGE }).on('POST', '/api/auth/init', { status: 409 });
    const error = await freshClient(fake).auth.provision(PARAMS).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as HemDeviceStateError).message).toContain('already initialised, busy or in a self-test failure state');
    expect((error as HemDeviceStateError).operation).toBe('auth.provision');
    expect(fake.requestsTo('POST', '/api/auth/init')).toHaveLength(1);
  });

  // verifies: REQ-AUTH-022, REQ-AUTH-021
  it('stops at a 409 of the challenge: nothing is submitted', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/init', { status: 409 });
    await expect(freshClient(fake).auth.provision(PARAMS)).rejects.toThrow(HemDeviceStateError);
    expect(fake.requests).toHaveLength(1);
  });

  // verifies: REQ-AUTH-022, REQ-AUTH-021
  it('maps a 403 of either request to HemForbiddenError that says a check-in is needed', async () => {
    for (const fake of [
      new FakeFetch().on('GET', '/api/auth/init', { status: 403 }),
      new FakeFetch().on('GET', '/api/auth/init', { body: CHALLENGE }).on('POST', '/api/auth/init', { status: 403 }),
    ]) {
      const error = await freshClient(fake).auth.provision(PARAMS).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HemForbiddenError);
      expect((error as HemForbiddenError).message).toContain('check-in');
      expect(fake.requestsTo('POST', '/api/auth/init').length).toBeLessThanOrEqual(1);
    }
  });

  // verifies: REQ-AUTH-022
  it('maps a 406 (configuration not written) to HemOperationFailedError saying the device is still uninitialised, and never repeats the call', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/init', { body: CHALLENGE }).on('POST', '/api/auth/init', { status: 406 });
    const error = await freshClient(fake).auth.provision(PARAMS).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemOperationFailedError);
    expect((error as HemOperationFailedError).message).toMatch(/could not write the configuration; it is still uninitialised/);
    expect(fake.requestsTo('GET', '/api/auth/init')).toHaveLength(1);
    expect(fake.requestsTo('POST', '/api/auth/init')).toHaveLength(1);
  });

  // verifies: REQ-AUTH-022
  it('maps a 500 of the submission to HemDeviceError saying the device may already be initialised, and never repeats the call', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/init', { body: CHALLENGE }).on('POST', '/api/auth/init', { status: 500 });
    const error = await freshClient(fake).auth.provision(PARAMS).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceError);
    expect((error as HemDeviceError).status).toBe(500);
    expect((error as HemDeviceError).message).toContain('may already be initialised');
    expect(fake.requestsTo('POST', '/api/auth/init')).toHaveLength(1);
  });

  // verifies: REQ-AUTH-022
  it('never sends cc_mode, also when an untyped caller passes one', async () => {
    const fake = device();
    await freshClient(fake).auth.provision({ ...PARAMS, config: { ...CONFIG, cc_mode: 15, ccMode: 15 } as never });
    const cfg = claimsOf((fake.requests[1]?.json() as { init: string }).init)['cfg'] as Record<string, unknown>;
    expect(cfg).not.toHaveProperty('cc_mode');
    expect(cfg).not.toHaveProperty('ccMode');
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
    [{ ...PARAMS, config: { ...CONFIG, storage: { ip: '1.2.3.4/24', storageMode: 81, storageDisk0Size: 1 } } }, 'config.storage.dnsd'],
    [{ ...PARAMS, config: { ...CONFIG, storage: { storageMode: 81, storageDisk0Size: 1, dnsd: true } } }, 'config.storage.ip'],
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

/** The `cfg` claim a provisioning posted. */
async function postedCfg(params: ProvisionParams): Promise<Record<string, unknown>> {
  const fake = new FakeFetch().on('GET', '/api/auth/init', { body: CHALLENGE }).on('POST', '/api/auth/init', { body: { instanceid: 'uuid-1', token: TOKEN } });
  await freshClient(fake).auth.provision(params);
  return claimsOf((fake.requestsTo('POST', '/api/auth/init')[0]?.json() as { init: string }).init)['cfg'] as Record<string, unknown>;
}

async function refusal(params: unknown): Promise<{ parameter: string | undefined; requests: number }> {
  const fake = new FakeFetch();
  const error = await freshClient(fake).auth.provision(params as ProvisionParams).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(HemValidationError);
  return { parameter: (error as HemValidationError).parameter, requests: fake.requests.length };
}

describe('auth.provision device policy', () => {
  // verifies: REQ-AUTH-031
  it('sends no policy member for no policy and for []', async () => {
    expect(await postedCfg(PARAMS)).not.toHaveProperty('policy');
    expect(await postedCfg({ ...PARAMS, config: { ...CONFIG, policy: [] } })).not.toHaveProperty('policy');
  });

  // verifies: REQ-AUTH-031
  it('sends all three names once, in the device order, whatever the order and repetitions given', async () => {
    const cfg = await postedCfg({ ...PARAMS, config: { ...CONFIG, policy: ['pubkey_in_list', 'raw_ecdh_enabled', 'pubkey_in_list', 'pubkey_in_search'] } });
    expect(cfg['policy']).toEqual(['raw_ecdh_enabled', 'pubkey_in_search', 'pubkey_in_list']);
    expect(DEVICE_POLICY_NAMES).toEqual(['raw_ecdh_enabled', 'pubkey_in_search', 'pubkey_in_list']);
  });

  // verifies: REQ-AUTH-031
  it('sends a single name as given', async () => {
    expect((await postedCfg({ ...PARAMS, config: { ...CONFIG, policy: ['pubkey_in_list'] } }))['policy']).toEqual(['pubkey_in_list']);
  });

  // verifies: REQ-AUTH-031
  it.each([
    ['an unknown name', ['raw_ecdh_enabled', 'pubkey_in_keys']],
    ['a non-string item', ['raw_ecdh_enabled', 1]],
    ['a name in another case', ['RAW_ECDH_ENABLED']],
    ['a string instead of a list', 'raw_ecdh_enabled'],
    ['null', null],
  ])('refuses %s with HemValidationError and zero requests', async (_, policy) => {
    expect(await refusal({ ...PARAMS, config: { ...CONFIG, policy } })).toEqual({ parameter: 'config.policy', requests: 0 });
  });
});

describe('auth.provision configuration limits', () => {
  // Multi-byte text at the byte limit: '€' is 3 bytes of UTF-8, 'é' 2.
  const atLimit = (bytes: number): string => '€'.repeat(Math.floor(bytes / 3)) + 'a'.repeat(bytes % 3);

  // verifies: REQ-AUTH-022, REQ-API-020
  it.each([
    ['user', 63],
    ['email', 63],
    ['hostname', 55],
    ['origin', 127],
  ] as const)('%s: accepts %i bytes of multi-byte UTF-8 and refuses one byte more with zero requests', async (field, max) => {
    const value = atLimit(max);
    expect(new TextEncoder().encode(value).length).toBe(max);
    expect(value.length).toBeLessThan(max);
    expect((await postedCfg({ ...PARAMS, config: { ...CONFIG, [field]: value } }))[field]).toBe(value);
    expect(await refusal({ ...PARAMS, config: { ...CONFIG, [field]: `${value}a` } })).toEqual({ parameter: `config.${field}`, requests: 0 });
    expect(await refusal({ ...PARAMS, config: { ...CONFIG, [field]: `${atLimit(max - 1)}é` } })).toEqual({ parameter: `config.${field}`, requests: 0 });
  });

  // verifies: REQ-AUTH-022
  it.each(STORAGE_MODES.map((mode) => [mode]))('accepts storage mode %i', async (storageMode) => {
    const cfg = await postedCfg({ ...PARAMS, config: { ...CONFIG, storage: { ip: '192.168.7.1/24', storageMode, storageDisk0Size: 0, dnsd: false } } });
    expect(cfg['storage_mode']).toBe(storageMode);
    expect(cfg['storage_disk0size']).toBe(0);
  });

  // verifies: REQ-AUTH-022
  it.each(['192.168.7.1', '192.168.7.1/0', '10.0.0.1/32', '255.255.255.255/8'])('accepts the address %s', async (ip) => {
    expect((await postedCfg({ ...PARAMS, config: { ...CONFIG, storage: { ip, storageMode: 81, storageDisk0Size: 8388608, dnsd: false } } }))['ip']).toBe(ip);
  });

  // verifies: REQ-AUTH-022, REQ-API-005
  it.each([
    [{ ip: '192.168.7.1/24', storageMode: 1, storageDisk0Size: 1, dnsd: true }, 'config.storage.storageMode'],
    [{ ip: '192.168.7.1/24', storageMode: 82, storageDisk0Size: 1, dnsd: true }, 'config.storage.storageMode'],
    [{ ip: '192.168.7.1/24', storageMode: '81', storageDisk0Size: 1, dnsd: true }, 'config.storage.storageMode'],
    [{ ip: '192.168.7.1/33', storageMode: 81, storageDisk0Size: 1, dnsd: true }, 'config.storage.ip'],
    [{ ip: '256.1.1.1', storageMode: 81, storageDisk0Size: 1, dnsd: true }, 'config.storage.ip'],
    [{ ip: '1.2.3', storageMode: 81, storageDisk0Size: 1, dnsd: true }, 'config.storage.ip'],
    [{ ip: ' 1.2.3.4', storageMode: 81, storageDisk0Size: 1, dnsd: true }, 'config.storage.ip'],
    [{ ip: '1.2.3.4/x', storageMode: 81, storageDisk0Size: 1, dnsd: true }, 'config.storage.ip'],
    [{ ip: 'fe80::1', storageMode: 81, storageDisk0Size: 1, dnsd: true }, 'config.storage.ip'],
    [{ ip: '1.2.3.4', storageMode: 81, storageDisk0Size: -1, dnsd: true }, 'config.storage.storageDisk0Size'],
    [{ ip: '1.2.3.4', storageMode: 81, storageDisk0Size: 1.5, dnsd: true }, 'config.storage.storageDisk0Size'],
    [{ ip: '1.2.3.4', storageMode: 81, storageDisk0Size: 1, dnsd: 'no' }, 'config.storage.dnsd'],
  ])('refuses storage %j naming %s with zero requests', async (storage, parameter) => {
    expect(await refusal({ ...PARAMS, config: { ...CONFIG, storage } })).toEqual({ parameter, requests: 0 });
  });

  // verifies: REQ-AUTH-022
  it.each([
    [{ ctx: -1 }, 'config.ctx'],
    [{ ctx: 1.5 }, 'config.ctx'],
    [{ user: 7 }, 'config.user'],
    [{ email: '' }, 'config.email'],
  ])('refuses %j naming %s with zero requests', async (change, parameter) => {
    expect(await refusal({ ...PARAMS, config: { ...CONFIG, ...change } })).toEqual({ parameter, requests: 0 });
  });
});
