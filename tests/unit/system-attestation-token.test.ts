// Attestation with a caller nonce (GET …/attestation/{nonce}) and the signed
// attestation token (POST …/attestation) of firmware 1.3.1: the nonce in the
// path, the genuine binding check, the token request body and its rules, the
// TLS rule per invocation, the scope postures and the decoded JWS
// (OAS 2690-2967, 8993-9006, 10745-11131).
import { describe, expect, it } from 'vitest';
import {
  HemBadRequestError,
  HemDeviceError,
  HemDeviceStateError,
  HemForbiddenError,
  HemProtocolError,
  HemTlsRequiredError,
  HemValidationError,
} from '../../src/index.js';
import { ATT_DEVICE_PAYLOAD, ATT_DEVICE_RESULT, ATT_HEADER, ATT_KEY_PAYLOAD, ATT_KEY_RESULT, ATT_NONCE, ATT_NONCE_B64, attestationJws } from '../support/attestation.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';
import { claimsOf } from '../support/login.js';

const KID = '0123456789abcdef0123456789abcdef';
const STATUS = { ctx: 0, uptime: 1, temp: 30, fls_state: 0, cc_mode: 0 };
/** A nonce-less genuine token (OAS 2614-2619): SKID, TS and SIG in standard base64. */
const HEAD = 'FgGbp8ddkg5JjxKlt36pUNHKKQQ=.MTc5NDU3NjI0MQ==.7c5ee794usph3MBmjgiyW4hFzxC3A8NCv4SQrmmhyHxuJA9RI9TZZnzEZjWwiFkxr2b2lX/gIRmMcmjp8Qa4Dg==';
const b64 = (data: Uint8Array): string => btoa(String.fromCharCode(...data));
const b64url = (data: Uint8Array): string => b64(data).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const segmentOf = (value: unknown): string => b64url(new TextEncoder().encode(JSON.stringify(value)));

const device = (): FakeFetch => loginDevice().always('GET', '/api/system/status', { body: STATUS });
const NONCE_ROUTE = /^\/api\/system\/config\/attestation\/.+$/;
/** The nonce form, answering with the path nonce bound into genuine (OAS 2898-2903). */
const nonceDevice = (): FakeFetch => device().always('GET', NONCE_ROUTE, (request) => ({ body: { genuine: `${request.path.split('/').at(-1) ?? ''}.${HEAD}`, crt: 'AQI=' } }));
const tokenDevice = (payload: unknown = ATT_DEVICE_PAYLOAD): FakeFetch => device().always('POST', '/api/system/config/attestation', { body: { attestation: attestationJws(payload) } });
const bodyOf = (fake: FakeFetch): unknown => fake.requestsTo('POST', '/api/system/config/attestation').at(-1)?.json();
const bearerOf = (fake: FakeFetch, method: string, path: string | RegExp): string | undefined => fake.requestsTo(method, path).at(-1)?.headers['authorization'];

describe('system.attestation with a nonce', () => {
  // verifies: REQ-SYS-036, REQ-API-004
  it.each([
    [32, 43],
    [64, 86],
  ])('sends a %i-byte challenge as a %i-character base64url path segment without padding', async (size, length) => {
    const nonce = new Uint8Array(size).fill(0xfb);
    const fake = nonceDevice();
    const material = await loggedInClient(fake).system.attestation({ nonce });
    const request = fake.requestsTo('GET', NONCE_ROUTE)[0];
    const segment = request?.path.slice('/api/system/config/attestation/'.length) ?? '';
    expect(segment).toHaveLength(length);
    expect(segment).toBe(b64url(nonce));
    // 0xfb bytes are `+` and `/` in standard base64: the URL-safe alphabet is used, with no padding.
    expect(segment).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(segment).toContain('-');
    expect(segment).toContain('_');
    expect(request?.url.href).toBe(`https://my.ence.do/api/system/config/attestation/${segment}`);
    expect(material).toEqual({ genuine: `${segment}.${HEAD}`, crt: Uint8Array.from([1, 2]) });
  });

  // verifies: REQ-SYS-036
  it.each([31, 65, 0])('refuses a %i-byte challenge before any request', async (size) => {
    const fake = nonceDevice();
    const error = await loggedInClient(fake).system.attestation({ nonce: new Uint8Array(size) }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('nonce');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-036
  it('refuses a challenge that is not bytes', async () => {
    const fake = nonceDevice();
    await expect(loggedInClient(fake).system.attestation({ nonce: 'x'.repeat(43) as unknown as Uint8Array })).rejects.toThrow(HemValidationError);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-036
  it('refuses a genuine bound to another nonce, or without its four segments', async () => {
    const other = b64url(new Uint8Array(32).fill(1));
    for (const genuine of [`${other}.${HEAD}`, HEAD, `${b64url(ATT_NONCE)}.${HEAD.split('.').slice(0, 2).join('.')}`, `${b64url(ATT_NONCE)}..${HEAD}`, `${b64url(ATT_NONCE)}.${HEAD}.x`]) {
      const fake = device().on('GET', NONCE_ROUTE, { body: { genuine, crt: 'AQI=' } });
      const error = await loggedInClient(fake).system.attestation({ nonce: ATT_NONCE }).catch((e: unknown) => e);
      expect(error, genuine).toBeInstanceOf(HemProtocolError);
      expect((error as Error).message, genuine).toMatch(/"genuine"/);
    }
  });

  // verifies: REQ-SYS-036, REQ-SYS-018
  it('returns the material of the nonce-less form, the members as DER bytes', async () => {
    const segment = b64url(ATT_NONCE);
    const fake = device().on('GET', NONCE_ROUTE, { body: { genuine: `${segment}.${HEAD}`, csr: 'MAA=', key: 'AQ==', future: 1 } });
    expect(await loggedInClient(fake).system.attestation({ nonce: ATT_NONCE })).toEqual({ genuine: `${segment}.${HEAD}`, csr: Uint8Array.from([0x30, 0]), key: Uint8Array.from([1]) });
  });

  // verifies: REQ-SYS-036, REQ-AUTH-030, REQ-SYS-017
  it('takes any valid token: a cached key token is reused, an empty cache logs in for keymgmt:list, a fresh device gets none', async () => {
    const reuse = nonceDevice().always('POST', '/api/crypto/hmac/hash', { body: { mac: 'AQ==' } });
    const client = loggedInClient(reuse);
    await client.crypto.hmac({ kid: KID, msg: Uint8Array.from([1]) });
    await client.system.attestation({ nonce: ATT_NONCE });
    expect(loginScopes(reuse)).toEqual([`keymgmt:use:${KID}`]);
    expect(bearerOf(reuse, 'GET', NONCE_ROUTE)).toBe(bearerOf(reuse, 'POST', '/api/crypto/hmac/hash'));

    const empty = nonceDevice();
    await loggedInClient(empty).system.attestation({ nonce: ATT_NONCE });
    expect(loginScopes(empty)).toEqual(['keymgmt:list']);

    const fresh = loginDevice()
      .always('GET', '/api/system/status', { body: { ...STATUS, inited: false } })
      .always('GET', NONCE_ROUTE, (request) => ({ body: { genuine: `${request.path.split('/').at(-1) ?? ''}.${HEAD}` } }));
    await loggedInClient(fresh).system.attestation({ nonce: ATT_NONCE });
    expect(loginScopes(fresh)).toEqual([]);
    expect(bearerOf(fresh, 'GET', NONCE_ROUTE)).toBeUndefined();
  });

  // verifies: REQ-SYS-036, REQ-NET-003
  it('is sent over plain HTTP', async () => {
    const fake = nonceDevice();
    await loggedInClient(fake, { url: 'http://192.168.7.1' }).system.attestation({ nonce: ATT_NONCE });
    expect(fake.requestsTo('GET', NONCE_ROUTE)[0]?.url.protocol).toBe('http:');
  });

  // verifies: REQ-SYS-036
  it('maps the 409 of a busy device and keeps a 500 atecc tag', async () => {
    const busy = device().on('GET', NONCE_ROUTE, { status: 409 });
    await expect(loggedInClient(busy).system.attestation({ nonce: ATT_NONCE })).rejects.toThrow(HemDeviceStateError);
    const failed = device().on('GET', NONCE_ROUTE, { status: 500, body: 'atecc_5', headers: { 'content-type': 'application/json' } });
    const error = await loggedInClient(failed).system.attestation({ nonce: ATT_NONCE }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceError);
    expect((error as HemDeviceError).bodyText).toBe('atecc_5');
  });
});

describe('system.attestationToken: the request', () => {
  // verifies: REQ-SYS-037, REQ-API-004
  it('sends nonce as padded standard base64 and aud, and nothing else without the optional parameters', async () => {
    const fake = tokenDevice();
    await loggedInClient(fake).system.attestationToken({ nonce: ATT_NONCE, aud: 'encedo-cctest-t13' });
    expect(bodyOf(fake)).toEqual({ nonce: ATT_NONCE_B64, aud: 'encedo-cctest-t13' });
    expect(ATT_NONCE_B64).toMatch(/[+/]/);
    expect(ATT_NONCE_B64.endsWith('=')).toBe(true);
    const request = fake.requestsTo('POST', '/api/system/config/attestation')[0];
    expect(request?.headers['content-type']).toBe('application/json');
  });

  // verifies: REQ-SYS-037
  it('sends kid, include_metadata and pop_args only when given; each proof method maps to its field', async () => {
    const eph = Uint8Array.from([2, ...new Uint8Array(32).fill(3)]);
    const ct = new Uint8Array(768).fill(4);
    const enc = new Uint8Array(65).fill(5);
    const cases: [Parameters<ReturnType<typeof loggedInClient>['system']['attestationToken']>[0], unknown][] = [
      [{ nonce: ATT_NONCE, aud: 'a', kid: KID }, { nonce: ATT_NONCE_B64, aud: 'a', kid: KID }],
      [{ nonce: ATT_NONCE, aud: 'a', kid: KID, includeMetadata: false }, { nonce: ATT_NONCE_B64, aud: 'a', kid: KID, include_metadata: false }],
      [{ nonce: ATT_NONCE, aud: 'a', kid: KID, includeMetadata: true, pop: {} }, { nonce: ATT_NONCE_B64, aud: 'a', kid: KID, include_metadata: true, pop_args: {} }],
      [{ nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { verifierEphPub: eph } }, { nonce: ATT_NONCE_B64, aud: 'a', kid: KID, pop_args: { verifier_eph_pub: b64(eph) } }],
      [{ nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { ciphertext: ct } }, { nonce: ATT_NONCE_B64, aud: 'a', kid: KID, pop_args: { ciphertext: b64(ct) } }],
      [{ nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { enc } }, { nonce: ATT_NONCE_B64, aud: 'a', kid: KID, pop_args: { enc: b64(enc) } }],
      [{ nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { enc: undefined, ciphertext: undefined } }, { nonce: ATT_NONCE_B64, aud: 'a', kid: KID, pop_args: {} }],
    ];
    for (const [params, body] of cases) {
      const fake = tokenDevice();
      await loggedInClient(fake).system.attestationToken(params);
      expect(bodyOf(fake), JSON.stringify(body)).toEqual(body);
    }
  });

  // verifies: REQ-SYS-037, REQ-API-019, REQ-API-020
  it.each([
    ['a 31-byte nonce', { nonce: new Uint8Array(31), aud: 'a' }, 'nonce'],
    ['a 65-byte nonce', { nonce: new Uint8Array(65), aud: 'a' }, 'nonce'],
    ['a nonce that is not bytes', { nonce: ATT_NONCE_B64, aud: 'a' }, 'nonce'],
    ['an empty aud', { nonce: ATT_NONCE, aud: '' }, 'aud'],
    ['a 65-character aud', { nonce: ATT_NONCE, aud: 'x'.repeat(65) }, 'aud'],
    ['a non-printable aud character', { nonce: ATT_NONCE, aud: 'a\tb' }, 'aud'],
    ['a non-ASCII aud character', { nonce: ATT_NONCE, aud: 'é' }, 'aud'],
    ['a missing aud', { nonce: ATT_NONCE }, 'aud'],
    ['a kid of 31 characters', { nonce: ATT_NONCE, aud: 'a', kid: KID.slice(1) }, 'kid'],
    ['a kid that is not hex', { nonce: ATT_NONCE, aud: 'a', kid: `g${KID.slice(1)}` }, 'kid'],
    ['a proof without kid', { nonce: ATT_NONCE, aud: 'a', pop: {} }, 'pop'],
    ['metadata without kid', { nonce: ATT_NONCE, aud: 'a', includeMetadata: true }, 'includeMetadata'],
    ['metadata that is not a boolean', { nonce: ATT_NONCE, aud: 'a', kid: KID, includeMetadata: 1 }, 'includeMetadata'],
    ['two proof fields', { nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { verifierEphPub: new Uint8Array(33), enc: new Uint8Array(65) } }, 'pop'],
    ['three proof fields', { nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { verifierEphPub: new Uint8Array(33), ciphertext: new Uint8Array(768), enc: new Uint8Array(65) } }, 'pop'],
    ['a KEM ciphertext of 1000 bytes', { nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { ciphertext: new Uint8Array(1000) } }, 'pop.ciphertext'],
    ['an HPKE enc of 64 bytes', { nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { enc: new Uint8Array(64) } }, 'pop.enc'],
    ['an ephemeral key of 71 bytes', { nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { verifierEphPub: new Uint8Array(71) } }, 'pop.verifierEphPub'],
    ['an empty ephemeral key', { nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { verifierEphPub: new Uint8Array(0) } }, 'pop.verifierEphPub'],
    ['an empty ciphertext', { nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { ciphertext: new Uint8Array(0) } }, 'pop.ciphertext'],
    ['an empty enc', { nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { enc: new Uint8Array(0) } }, 'pop.enc'],
    ['a proof field that is not bytes', { nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { enc: b64(new Uint8Array(65)) } }, 'pop.enc'],
    ['a proof that is not an object', { nonce: ATT_NONCE, aud: 'a', kid: KID, pop: null }, 'pop'],
    ['an unknown proof member', { nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { mac: new Uint8Array(32) } }, 'pop.mac'],
    ['an unknown parameter', { nonce: ATT_NONCE, aud: 'a', popArgs: {} }, 'popArgs'],
  ])('refuses %s before any request', async (_name, params, parameter) => {
    const fake = tokenDevice();
    const error = await loggedInClient(fake).system.attestationToken(params as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-API-019
  it('names "omit it for none" when a proof field is empty', async () => {
    const error = await loggedInClient(tokenDevice()).system.attestationToken({ nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { ciphertext: new Uint8Array(0) } }).catch((e: unknown) => e);
    expect((error as Error).message).toMatch(/omit it for none/);
  });

  // verifies: REQ-SYS-037
  it('accepts every documented proof size', async () => {
    for (const ciphertext of [768, 1088, 1568]) await loggedInClient(tokenDevice()).system.attestationToken({ nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { ciphertext: new Uint8Array(ciphertext) } });
    for (const enc of [32, 56, 65, 97, 133, 768, 1088, 1568]) await loggedInClient(tokenDevice()).system.attestationToken({ nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { enc: new Uint8Array(enc) } });
    for (const eph of [1, 32, 33, 49, 56, 67, 70]) await loggedInClient(tokenDevice()).system.attestationToken({ nonce: new Uint8Array(64), aud: 'x'.repeat(64), kid: KID, pop: { verifierEphPub: new Uint8Array(eph) } });
  });
});

describe('system.attestationToken: scope and TLS', () => {
  // verifies: REQ-SYS-037, REQ-AUTH-005
  it('with kid requests exactly keymgmt:use:<kid> with the hex case as given, and sends that kid', async () => {
    for (const kid of [KID, KID.toUpperCase(), 'ABCdef0123456789abcdef0123456789']) {
      const fake = tokenDevice();
      await loggedInClient(fake).system.attestationToken({ nonce: ATT_NONCE, aud: 'a', kid, pop: {} });
      expect(loginScopes(fake), kid).toEqual([`keymgmt:use:${kid}`]);
      expect((bodyOf(fake) as { kid: string }).kid).toBe(kid);
      const bearer = (bearerOf(fake, 'POST', '/api/system/config/attestation') ?? '').replace('Bearer ', '');
      expect(claimsOf(bearer)['scope']).toBe(`keymgmt:use:${kid}`);
    }
  });

  // verifies: REQ-SYS-037, REQ-AUTH-005
  it('with kid reuses a cached keymgmt:use:<kid> token, not another one', async () => {
    const other = 'ffeeddccbbaa99887766554433221100';
    const fake = tokenDevice().always('POST', '/api/crypto/hmac/hash', { body: { mac: 'AQ==' } });
    const client = loggedInClient(fake);
    await client.crypto.hmac({ kid: KID, msg: Uint8Array.from([1]) });
    const keyBearer = bearerOf(fake, 'POST', '/api/crypto/hmac/hash');
    await client.crypto.hmac({ kid: other, msg: Uint8Array.from([1]) });
    await client.system.attestationToken({ nonce: ATT_NONCE, aud: 'a', kid: KID });
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`, `keymgmt:use:${other}`]);
    expect(bearerOf(fake, 'POST', '/api/system/config/attestation')).toBe(keyBearer);
  });

  // verifies: REQ-SYS-037, REQ-NET-003
  it.each([
    ['without a proof', {}],
    ['with a signature proof', { pop: {} }],
    ['with an ECDH proof', { pop: { verifierEphPub: new Uint8Array(33) } }],
    ['with metadata', { includeMetadata: true }],
  ])('with kid %s on an http: client raises HemTlsRequiredError with zero fetch calls, the login included', async (_name, extra) => {
    const fake = tokenDevice();
    const error = await loggedInClient(fake, { url: 'http://192.168.7.1' }).system.attestationToken({ nonce: ATT_NONCE, aud: 'a', kid: KID, ...extra }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemTlsRequiredError);
    expect((error as HemTlsRequiredError).operation).toBe('system.attestationToken');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-037, REQ-NET-003
  it('without kid is sent over plain HTTP', async () => {
    const fake = tokenDevice();
    await loggedInClient(fake, { url: 'http://192.168.7.1' }).system.attestationToken({ nonce: ATT_NONCE, aud: 'a' });
    expect(fake.requestsTo('POST', '/api/system/config/attestation')[0]?.url.protocol).toBe('http:');
  });

  // verifies: REQ-SYS-037, REQ-AUTH-030
  it('without kid takes any valid token: the most recent cached one, else a keymgmt:list login', async () => {
    const reuse = tokenDevice().always('POST', '/api/crypto/hmac/hash', { body: { mac: 'AQ==' } });
    const client = loggedInClient(reuse);
    await client.crypto.hmac({ kid: KID, msg: Uint8Array.from([1]) });
    await client.system.attestationToken({ nonce: ATT_NONCE, aud: 'a' });
    expect(loginScopes(reuse)).toEqual([`keymgmt:use:${KID}`]);
    expect(bearerOf(reuse, 'POST', '/api/system/config/attestation')).toBe(bearerOf(reuse, 'POST', '/api/crypto/hmac/hash'));

    const empty = tokenDevice();
    const second = loggedInClient(empty);
    await second.system.attestationToken({ nonce: ATT_NONCE, aud: 'a' });
    await second.system.attestationToken({ nonce: ATT_NONCE, aud: 'b' });
    expect(loginScopes(empty)).toEqual(['keymgmt:list']);
  });

  // verifies: REQ-SYS-037, REQ-SYS-017
  it('without kid on a device that is not initialised goes without a token; with kid the login challenge already fails with 409', async () => {
    const fresh = loginDevice()
      .always('GET', '/api/system/status', { body: { ...STATUS, inited: false } })
      .always('POST', '/api/system/config/attestation', { body: { attestation: attestationJws({ ...ATT_DEVICE_PAYLOAD, auth: undefined }) } });
    const token = await loggedInClient(fresh).system.attestationToken({ nonce: ATT_NONCE, aud: 'a' });
    expect(token.payload.auth).toBeUndefined();
    expect(loginScopes(fresh)).toEqual([]);
    expect(bearerOf(fresh, 'POST', '/api/system/config/attestation')).toBeUndefined();

    // The kid form has no tokenless path: it logs in for keymgmt:use:<kid>, and an
    // uninitialised device refuses the login challenge with 409 (OAS 643-645, 716),
    // so the device's own 403 (OAS 2709-2710) is never reached.
    const withKid = new FakeFetch()
      .always('GET', '/api/auth/token', { status: 409 })
      .always('GET', '/api/system/status', { body: { ...STATUS, inited: false } })
      .on('POST', '/api/system/config/attestation', { status: 403 });
    await expect(loggedInClient(withKid).system.attestationToken({ nonce: ATT_NONCE, aud: 'a', kid: KID })).rejects.toThrow(HemDeviceStateError);
    expect(withKid.requestsTo('GET', '/api/auth/token')).toHaveLength(1);
    expect(loginScopes(withKid)).toEqual([]);
    expect(withKid.requestsTo('POST', '/api/system/config/attestation')).toHaveLength(0);
    expect(operationRequests(withKid).filter((r) => r.path === '/api/system/status')).toHaveLength(0);
  });
});

describe('system.attestationToken: the reply', () => {
  // verifies: REQ-SYS-037, REQ-API-004
  it('returns the JWS verbatim with its header and payload decoded and the signature as bytes', async () => {
    const jws = attestationJws();
    const fake = device().on('POST', '/api/system/config/attestation', { body: { attestation: jws, future: 1 } });
    expect(await loggedInClient(fake).system.attestationToken({ nonce: ATT_NONCE, aud: 'aud' })).toEqual({ token: jws, ...ATT_DEVICE_RESULT });
  });

  // verifies: REQ-SYS-037, REQ-API-004
  it('decodes the key block and the proof: public key, description and proof as bytes', async () => {
    const jws = attestationJws(ATT_KEY_PAYLOAD);
    const fake = device().on('POST', '/api/system/config/attestation', { body: { attestation: jws } });
    expect(await loggedInClient(fake).system.attestationToken({ nonce: ATT_NONCE, aud: 'aud', kid: KID, includeMetadata: true, pop: {} })).toEqual({ token: jws, ...ATT_KEY_RESULT });
  });

  // verifies: REQ-SYS-037, REQ-API-006
  it('keeps the optional claims and drops unknown ones', async () => {
    const payload = {
      ...ATT_KEY_PAYLOAD,
      future: 1,
      device: { ...(ATT_DEVICE_PAYLOAD['device'] as object), fw_cid: 'bafy1', bl_cid: 'bafy2', extra: true },
      auth: { v: 1, mth: 'ext', akid: KID, actx: { v: 1, lock: 'pin' }, org: 'https://app', tts: false },
      key: { ...(ATT_KEY_PAYLOAD['key'] as object), pubkey: { primary: 'AQ==', derived: 'Ag==' }, properties: { derived: true } },
      pop: { mac: 'Aw==' },
    };
    const token = await loggedInClient(device().on('POST', '/api/system/config/attestation', { body: { attestation: attestationJws(payload) } })).system.attestationToken({ nonce: ATT_NONCE, aud: 'aud' });
    expect(token.payload.device).toEqual({ hwv: 'PPA rev 2.2', fwv: 'Encedo nGINE FW v1.3.1', blv: 'Encedo Secure Bootloader v2.0.2', assurance: 'hard', ccMode: 0, policy: ['raw_ecdh_enabled'], fwCid: 'bafy1', blCid: 'bafy2' });
    expect(token.payload.auth).toEqual({ v: 1, mth: 'ext', akid: KID, actx: { v: 1, lock: 'pin' }, org: 'https://app', tts: false });
    expect(token.payload.key?.pubkey).toEqual({ primary: Uint8Array.from([1]), derived: Uint8Array.from([2]) });
    expect(token.payload.key?.properties).toEqual({ derived: true });
    expect(token.payload.pop).toEqual({ mac: Uint8Array.from([3]) });
    expect(token.payload).not.toHaveProperty('future');
  });

  // verifies: REQ-SYS-037
  it.each([
    ['two segments', `${segmentOf(ATT_HEADER)}.${segmentOf(ATT_DEVICE_PAYLOAD)}`],
    ['four segments', `${attestationJws()}.AA`],
    ['padding in a segment', attestationJws().replace(/\.([^.]+)$/, '.$1==')],
    ['standard-alphabet characters', `${segmentOf(ATT_HEADER)}.${segmentOf(ATT_DEVICE_PAYLOAD)}.ab+/`],
    ['an empty segment', `${segmentOf(ATT_HEADER)}..AAAA`],
    ['a payload that is not JSON', attestationJws(b64url(new TextEncoder().encode('{not json')))],
    ['a payload that is a JSON array', attestationJws([1, 2])],
    ['a payload that is a JSON string', attestationJws('InN0cmluZyI')],
    ['a header that is not JSON', attestationJws(ATT_DEVICE_PAYLOAD, 'bm90IGpzb24')],
    ['a header that is JSON null', attestationJws(ATT_DEVICE_PAYLOAD, null)],
    ['a value that is not a string', 5],
  ])('refuses %s with HemProtocolError', async (_name, attestation) => {
    const fake = device().on('POST', '/api/system/config/attestation', { body: { attestation } });
    await expect(loggedInClient(fake).system.attestationToken({ nonce: ATT_NONCE, aud: 'a' })).rejects.toThrow(HemProtocolError);
  });

  // verifies: REQ-SYS-037, REQ-API-006
  it.each([
    ['payload', 'iss'],
    ['payload', 'aud'],
    ['payload', 'iat'],
    ['payload', 'exp'],
    ['payload', 'nonce'],
    ['payload', 'jti'],
    ['payload', 'device'],
    ['payload', 'device.hwv'],
    ['payload', 'device.assurance'],
    ['payload', 'device.cc_mode'],
    ['payload', 'device.policy'],
    ['payload', 'auth.mth'],
    ['payload', 'auth.tts'],
    ['payload', 'key.kid'],
    ['payload', 'key.modes'],
    ['payload', 'key.properties'],
    ['payload', 'key.properties.derived'],
    ['payload', 'key.pubkey.primary'],
    ['header', 'alg'],
    ['header', 'typ'],
    ['header', 'kid'],
    ['header', 'jwk'],
    ['header', 'jwk.x'],
  ])('refuses a token whose %s lacks the required claim %s, naming it', async (part, path) => {
    const strip = (value: Record<string, unknown>, names: string[]): Record<string, unknown> => {
      const [first, ...rest] = names as [string, ...string[]];
      if (rest.length === 0) return Object.fromEntries(Object.entries(value).filter(([name]) => name !== first));
      return { ...value, [first]: strip(value[first] as Record<string, unknown>, rest) };
    };
    const payload = part === 'payload' ? strip(ATT_KEY_PAYLOAD, path.split('.')) : ATT_KEY_PAYLOAD;
    const header = part === 'header' ? strip(ATT_HEADER, path.split('.')) : ATT_HEADER;
    const fake = device().on('POST', '/api/system/config/attestation', { body: { attestation: attestationJws(payload, header) } });
    const error = await loggedInClient(fake).system.attestationToken({ nonce: ATT_NONCE, aud: 'a' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toContain(`${part} claim "${path}" is missing`);
  });

  // verifies: REQ-SYS-037, REQ-API-004
  it.each([
    ['nonce', { ...ATT_DEVICE_PAYLOAD, nonce: 'not base64!' }, 'is not valid base64'],
    ['iat', { ...ATT_DEVICE_PAYLOAD, iat: '1' }, 'is not an integer'],
    ['device.policy', { ...ATT_DEVICE_PAYLOAD, device: { ...(ATT_DEVICE_PAYLOAD['device'] as object), policy: [1] } }, 'is not an array of strings'],
    ['auth.tts', { ...ATT_DEVICE_PAYLOAD, auth: { v: 1, mth: 'pwd', tts: 'yes' } }, 'is not a boolean'],
    ['auth', { ...ATT_DEVICE_PAYLOAD, auth: [1] }, 'is not an object'],
  ])('refuses a claim %s of the wrong type, naming it', async (path, payload, problem) => {
    const fake = device().on('POST', '/api/system/config/attestation', { body: { attestation: attestationJws(payload) } });
    const error = await loggedInClient(fake).system.attestationToken({ nonce: ATT_NONCE, aud: 'a' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toContain(`"${path}" ${problem}`);
  });

  // verifies: REQ-SYS-037
  it('refuses a reply without the attestation field', async () => {
    const fake = device().on('POST', '/api/system/config/attestation', { body: {} });
    await expect(loggedInClient(fake).system.attestationToken({ nonce: ATT_NONCE, aud: 'a' })).rejects.toThrow(/"attestation" is missing/);
  });

  // verifies: REQ-SYS-037
  it('maps the device statuses: 400, 403, 409, 418, and a 500 with the bare tag atecc_6', async () => {
    const statuses: [number, new (...args: never[]) => Error][] = [
      [400, HemBadRequestError],
      [403, HemForbiddenError],
      [409, HemDeviceStateError],
      [418, HemTlsRequiredError],
    ];
    for (const [status, ErrorClass] of statuses) {
      const fake = device().on('POST', '/api/system/config/attestation', { status });
      await expect(loggedInClient(fake).system.attestationToken({ nonce: ATT_NONCE, aud: 'a', kid: KID, pop: {} }), String(status)).rejects.toThrow(ErrorClass);
    }
    const failed = device().on('POST', '/api/system/config/attestation', { status: 500, body: 'atecc_6', headers: { 'content-type': 'application/json' } });
    const error = await loggedInClient(failed).system.attestationToken({ nonce: ATT_NONCE, aud: 'a' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceError);
    expect((error as HemDeviceError).status).toBe(500);
    expect((error as HemDeviceError).bodyText).toBe('atecc_6');
    expect((error as HemDeviceError).body).toBe('atecc_6');
  });
});
