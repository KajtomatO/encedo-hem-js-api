// Audit log (M2, reworked M4 for firmware 1.3.1): the device log key and its
// labelled proof, the caller challenge, the local proof check, the paged listing
// with its statistics, the verbatim download with its 409 and short-body cases,
// and the mass-storage-only error mapping.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bytesToBase64Url, hexToBytes } from '../../src/codec/base64.js';
import {
  HemBadRequestError,
  HemDeviceError,
  HemDeviceStateError,
  HemProtocolError,
  HemUnsupportedError,
  HemValidationError,
  LOGGER_KEY_PROOF_LABEL,
  type LoggerKey,
  MAX_LOG_IDS_PER_PAGE,
  verifyLoggerKeyProof,
} from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';

const bytes = (length: number, fill = 0x41): Uint8Array => new Uint8Array(length).fill(fill);
const b64 = (data: Uint8Array): string => btoa(String.fromCharCode(...data));
const KEY = bytes(32, 1);
const NONCE = bytes(32, 2);
const SIGNED = bytes(64, 3);

// RFC 8032 §7.1 TEST 1: the secret key 9d61b1…7f60 and its public key.
const RFC8032_SECRET = hexToBytes('9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60');
const RFC8032_PUBLIC = hexToBytes('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a');
// Signatures by that key, computed once with Node's crypto.sign (Ed25519 is deterministic).
const PROOF_NONCE = Uint8Array.from({ length: 32 }, (_, i) => i);
/** Over `encedo-logger-key:v1:` ‖ 00 01 … 1f: the 1.3.1 proof (OAS 512-513). */
const LABELLED_SIGNATURE = hexToBytes('6e459dc311da43985608015ea5d41a1b1d21bd7e7a0f31df070e02a808dcd110ec8af07c5c4c7977e5ec139c418c653cdf386197caefdffe3377902306caf903');
/** Over the raw nonce 00 01 … 1f: the 1.2.2 proof. */
const RAW_SIGNATURE = hexToBytes('00c1db988bb12fd7351a6054ae3fac90fab7e4fc56b1651c7181f5f55f896f663933d3a90605d9058e9d0ac45950ee2d3c9c9b14857415587179fe0ccac35f09');
const PROOF_NONCE_64 = Uint8Array.from({ length: 64 }, (_, i) => 255 - i);
const LABELLED_SIGNATURE_64 = hexToBytes('087b072e3b9dfa065afd0a539ebe035eb5193ee35338f867bc34cbcc012ae24856b5c2bc4b19e5b6f23fc68ebc1b08e863942faaeb7735d6a7b166bf2bbec002');

const b64url = (data: Uint8Array): string => btoa(String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Sign `message` with the RFC 8032 TEST 1 key through Web Crypto (JWK import works in Node and the browser). */
async function rfc8032Sign(message: Uint8Array): Promise<Uint8Array> {
  const jwk = { kty: 'OKP', crv: 'Ed25519', d: b64url(RFC8032_SECRET), x: b64url(RFC8032_PUBLIC) };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'Ed25519' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, key, new Uint8Array(message)));
}

const labelled = (nonce: Uint8Array): Uint8Array => {
  const label = new TextEncoder().encode(LOGGER_KEY_PROOF_LABEL);
  const message = new Uint8Array(label.length + nonce.length);
  message.set(label);
  message.set(nonce, label.length);
  return message;
};

const flip = (data: Uint8Array, index: number): Uint8Array => {
  const copy = new Uint8Array(data);
  copy[index] = (copy[index] as number) ^ 0x01;
  return copy;
};

describe('LOGGER_KEY_PROOF_LABEL', () => {
  // verifies: REQ-SYS-041
  it('is exported from the package root and is the 21 ASCII bytes of encedo-logger-key:v1:', () => {
    expect(LOGGER_KEY_PROOF_LABEL).toBe('encedo-logger-key:v1:');
    const encoded = new TextEncoder().encode(LOGGER_KEY_PROOF_LABEL);
    expect(encoded).toHaveLength(21);
    expect([...encoded].every((b) => b >= 0x20 && b < 0x7f)).toBe(true);
  });
});

describe('verifyLoggerKeyProof', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const reply: LoggerKey = { key: RFC8032_PUBLIC, nonce: PROOF_NONCE, nonceSigned: LABELLED_SIGNATURE };

  // verifies: REQ-SYS-041
  it('accepts the fixed RFC 8032 vector over label ‖ nonce, for a 32- and a 64-byte nonce', async () => {
    expect(await verifyLoggerKeyProof(reply)).toBe(true);
    expect(await verifyLoggerKeyProof({ key: RFC8032_PUBLIC, nonce: PROOF_NONCE_64, nonceSigned: LABELLED_SIGNATURE_64 })).toBe(true);
  });

  // verifies: REQ-SYS-041
  it('agrees with a signature made in the test with the same key', async () => {
    const nonce = crypto.getRandomValues(new Uint8Array(48));
    const nonceSigned = await rfc8032Sign(labelled(nonce));
    expect(await verifyLoggerKeyProof({ key: RFC8032_PUBLIC, nonce, nonceSigned })).toBe(true);
    // The fixed vector is what Web Crypto produces too.
    expect(await rfc8032Sign(labelled(PROOF_NONCE))).toEqual(LABELLED_SIGNATURE);
  });

  // verifies: REQ-SYS-041
  it('rejects the 1.2.2 proof over the raw nonce', async () => {
    expect(await verifyLoggerKeyProof({ key: RFC8032_PUBLIC, nonce: PROOF_NONCE, nonceSigned: RAW_SIGNATURE })).toBe(false);
    expect(await rfc8032Sign(PROOF_NONCE)).toEqual(RAW_SIGNATURE);
  });

  // verifies: REQ-SYS-041
  it.each([
    ['a changed nonce byte', { nonce: flip(PROOF_NONCE, 31) }],
    ['a changed key byte', { key: flip(RFC8032_PUBLIC, 0) }],
    ['a changed signature byte', { nonceSigned: flip(LABELLED_SIGNATURE, 10) }],
    ['a changed last signature byte', { nonceSigned: flip(LABELLED_SIGNATURE, 63) }],
    ['a 31-byte key', { key: RFC8032_PUBLIC.subarray(0, 31) }],
    ['a 33-byte key', { key: Uint8Array.from([...RFC8032_PUBLIC, 0]) }],
    ['an empty key', { key: new Uint8Array() }],
    ['a 63-byte signature', { nonceSigned: LABELLED_SIGNATURE.subarray(0, 63) }],
    ['a 65-byte signature', { nonceSigned: Uint8Array.from([...LABELLED_SIGNATURE, 0]) }],
    ['an empty signature', { nonceSigned: new Uint8Array() }],
    ['a shorter nonce', { nonce: PROOF_NONCE.subarray(0, 31) }],
  ])('reports %s as not valid', async (_, change) => {
    expect(await verifyLoggerKeyProof({ ...reply, ...change })).toBe(false);
  });

  // verifies: REQ-SYS-041, REQ-SYS-040
  it('with an expected nonce, reports a different echoed nonce as not valid even when its signature is', async () => {
    expect(await verifyLoggerKeyProof(reply, PROOF_NONCE)).toBe(true);
    expect(await verifyLoggerKeyProof(reply, new Uint8Array(PROOF_NONCE))).toBe(true);
    expect(await verifyLoggerKeyProof(reply, flip(PROOF_NONCE, 0))).toBe(false);
    expect(await verifyLoggerKeyProof(reply, PROOF_NONCE.subarray(0, 31))).toBe(false);
    expect(await verifyLoggerKeyProof(reply, PROOF_NONCE_64)).toBe(false);
  });

  // verifies: REQ-SYS-041
  it.each([
    ['no reply', undefined],
    ['a base64 key', { ...reply, key: 'AQ==' }],
    ['no nonce', { key: RFC8032_PUBLIC, nonceSigned: LABELLED_SIGNATURE }],
  ])('refuses %s with HemValidationError', async (_, value) => {
    const error = await verifyLoggerKeyProof(value as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('reply');
    const expected = await verifyLoggerKeyProof(reply, 'AAAA' as never).catch((e: unknown) => e);
    expect((expected as HemValidationError).parameter).toBe('expectedNonce');
  });

  // verifies: REQ-SYS-041, REQ-BUILD-003
  it('raises HemUnsupportedError where Web Crypto has no Ed25519 (stubbed crypto.subtle)', async () => {
    vi.spyOn(globalThis.crypto.subtle, 'importKey').mockRejectedValue(new DOMException('Unrecognized algorithm name', 'NotSupportedError'));
    const error = await verifyLoggerKeyProof(reply).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as Error).message).toContain('Ed25519');
    // Also for a reply of the wrong lengths: the platform is detected first.
    await expect(verifyLoggerKeyProof({ ...reply, key: new Uint8Array(31) })).rejects.toThrow(HemUnsupportedError);
  });

  // verifies: REQ-SYS-041
  it('makes no request', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    await verifyLoggerKeyProof(reply);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('logger.key', () => {
  // verifies: REQ-SYS-009, REQ-AUTH-005, REQ-API-004
  it('sends GET /api/logger/key with scope logger:get and returns key, nonce and nonce_signed as bytes', async () => {
    const fake = loginDevice().on('GET', '/api/logger/key', { body: { key: b64(KEY), nonce: b64(NONCE), nonce_signed: b64(SIGNED), extra: 1 } });
    const result = await loggedInClient(fake).logger.key();
    expect(result).toEqual({ key: KEY, nonce: NONCE, nonceSigned: SIGNED });
    expect(loginScopes(fake)).toEqual(['logger:get']);
    const [request] = operationRequests(fake);
    expect(request?.method).toBe('GET');
    expect(request?.url.href).toBe('https://my.ence.do/api/logger/key');
    expect(Object.keys(request?.headers ?? {})).toEqual(['authorization']);
    expect(request?.body).toBeUndefined();
  });

  // verifies: REQ-SYS-009, REQ-SYS-041
  it('returns a reply whose labelled proof verifies locally', async () => {
    const fake = loginDevice().on('GET', '/api/logger/key', { body: { key: b64(RFC8032_PUBLIC), nonce: b64(PROOF_NONCE), nonce_signed: b64(LABELLED_SIGNATURE) } });
    expect(await verifyLoggerKeyProof(await loggedInClient(fake).logger.key())).toBe(true);
  });

  // verifies: REQ-SYS-009
  it('raises HemProtocolError when a field is missing', async () => {
    const fake = loginDevice().on('GET', '/api/logger/key', { body: { key: b64(KEY), nonce: b64(NONCE) } });
    await expect(loggedInClient(fake).logger.key()).rejects.toThrow(HemProtocolError);
  });

  // verifies: REQ-SYS-009
  it('raises HemDeviceStateError for 409 naming the 1.3.1 causes (OAS 8042)', async () => {
    const fake = loginDevice().on('GET', '/api/logger/key', { status: 409 });
    const error = await loggedInClient(fake).logger.key().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as Error).message).toMatch(/not initialised.*install or disk format/);
    expect((error as HemDeviceStateError).status).toBe(409);
  });
});

describe('logger.keyChallenge', () => {
  const challengeReply = (echo: Uint8Array) => ({ body: { key: b64(RFC8032_PUBLIC), nonce: b64(echo), nonce_signed: b64(SIGNED) } });

  // verifies: REQ-SYS-040, REQ-API-004, REQ-AUTH-005
  it.each([
    [32, 43],
    [64, 86],
    [48, 64],
  ])('sends a %i-byte challenge as a %i-character base64url segment without padding, scope logger:get', async (length, characters) => {
    // Bytes that hit both URL-safe characters (0xfb → '-', 0xff → '_' positions).
    const challenge = Uint8Array.from({ length }, (_, i) => (i % 3 === 0 ? 0xfb : i % 3 === 1 ? 0xff : 0xbf));
    const segment = bytesToBase64Url(challenge);
    expect(segment).toHaveLength(characters);
    expect(segment).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(segment).toMatch(/[-_]/);
    const fake = loginDevice().on('GET', `/api/logger/key/${segment}`, challengeReply(challenge));
    const result = await loggedInClient(fake).logger.keyChallenge(challenge);
    expect(result).toEqual({ key: RFC8032_PUBLIC, nonce: challenge, nonceSigned: SIGNED });
    expect(loginScopes(fake)).toEqual(['logger:get']);
    const [request] = operationRequests(fake);
    expect(request?.method).toBe('GET');
    expect(request?.url.href).toBe(`https://my.ence.do/api/logger/key/${segment}`);
    expect(request?.url.pathname).not.toContain('=');
    expect(request?.body).toBeUndefined();
  });

  // verifies: REQ-SYS-040, REQ-API-005
  it.each([
    ['31 bytes', bytes(31)],
    ['65 bytes', bytes(65)],
    ['no bytes', new Uint8Array()],
    ['base64 text', 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'],
    ['an array', Array.from({ length: 32 }, () => 0)],
    ['nothing', undefined],
  ])('refuses a challenge of %s with HemValidationError and no request', async (_, challenge) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).logger.keyChallenge(challenge as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('challenge');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-040
  it.each([
    ['another nonce', flip(bytes(32, 7), 3)],
    ['a shorter nonce', bytes(31, 7)],
    ['the challenge and more', bytes(33, 7)],
  ])('raises HemProtocolError when the reply echoes %s', async (_, echo) => {
    const challenge = bytes(32, 7);
    const fake = loginDevice().on('GET', `/api/logger/key/${bytesToBase64Url(challenge)}`, challengeReply(echo));
    const error = await loggedInClient(fake).logger.keyChallenge(challenge).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toMatch(/not the challenge sent/);
  });

  // verifies: REQ-SYS-040, REQ-SYS-041
  it('returns a challenge reply whose proof verifies with the challenge as the expected nonce', async () => {
    const fake = loginDevice().on('GET', `/api/logger/key/${bytesToBase64Url(PROOF_NONCE_64)}`, {
      body: { key: b64(RFC8032_PUBLIC), nonce: b64(PROOF_NONCE_64), nonce_signed: b64(LABELLED_SIGNATURE_64) },
    });
    const result = await loggedInClient(fake).logger.keyChallenge(PROOF_NONCE_64);
    expect(await verifyLoggerKeyProof(result, PROOF_NONCE_64)).toBe(true);
  });

  // verifies: REQ-SYS-040
  it.each([
    [400, HemBadRequestError, /refused the challenge/],
    [409, HemDeviceStateError, /not initialised/],
  ] as const)('maps %i with its meaning', async (status, ErrorClass, meaning) => {
    const challenge = bytes(32);
    const fake = loginDevice().on('GET', `/api/logger/key/${bytesToBase64Url(challenge)}`, { status });
    const error = await loggedInClient(fake).logger.keyChallenge(challenge).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorClass);
    expect((error as Error).message).toMatch(meaning);
  });

  // verifies: REQ-SYS-040, REQ-API-011
  it('leaves a 404 alone: the operation exists on every build', async () => {
    const challenge = bytes(32);
    const fake = loginDevice().on('GET', `/api/logger/key/${bytesToBase64Url(challenge)}`, { status: 404 });
    const error = await loggedInClient(fake).logger.keyChallenge(challenge).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceError);
    expect(error).not.toBeInstanceOf(HemUnsupportedError);
  });
});

describe('logger.list', () => {
  const page = (extra: Record<string, unknown> = {}) => ({ body: { offset: 0, total: 3, listed: 2, id: ['0000a1b2', 'deadbeef'], ...extra } });

  // verifies: REQ-SYS-010, REQ-AUTH-005
  it('sends /api/logger/list without parameters, /list/{offset} with an offset, /list/{offset}/{limit} with a limit; scope logger:get', async () => {
    const fake = loginDevice().always('GET', /^\/api\/logger\/list/, page());
    const client = loggedInClient(fake);
    await client.logger.list();
    await client.logger.list({ offset: 0 });
    await client.logger.list({ offset: 128 });
    await client.logger.list({ limit: 1 });
    await client.logger.list({ offset: 4, limit: 129 });
    await client.logger.list({ offset: 999_999_999, limit: 999_999_999 });
    expect(loginScopes(fake)).toEqual(['logger:get']);
    expect(operationRequests(fake).map((r) => r.url.pathname)).toEqual([
      '/api/logger/list',
      '/api/logger/list/0',
      '/api/logger/list/128',
      '/api/logger/list/0/1',
      '/api/logger/list/4/129',
      '/api/logger/list/999999999/999999999',
    ]);
    expect(operationRequests(fake).every((r) => r.method === 'GET' && r.body === undefined)).toBe(true);
    expect(MAX_LOG_IDS_PER_PAGE).toBe(128);
  });

  // verifies: REQ-SYS-010
  it('returns offset, total, listed and the ids, with oldest, newest and current when present', async () => {
    const fake = loginDevice()
      .on('GET', '/api/logger/list', page({ oldest: '0000a1b2', newest: 'deadbeef', current: 'deadbef0' }))
      .on('GET', '/api/logger/list/0/2', page());
    const client = loggedInClient(fake);
    expect(await client.logger.list()).toEqual({ offset: 0, total: 3, listed: 2, ids: ['0000a1b2', 'deadbeef'], oldest: '0000a1b2', newest: 'deadbeef', current: 'deadbef0' });
    const bare = await client.logger.list({ limit: 2 });
    expect(bare).toEqual({ offset: 0, total: 3, listed: 2, ids: ['0000a1b2', 'deadbeef'] });
    expect('current' in bare).toBe(false);
  });

  // verifies: REQ-SYS-010
  it('returns ids of either case in lower case (OAS 12838-12843), also oldest, newest and current', async () => {
    const fake = loginDevice().on('GET', '/api/logger/list', page({ id: ['0000A1B2', 'DeadBeef'], oldest: '0000A1B2', newest: 'DEADBEEF', current: 'DEADBEF0' }));
    const result = await loggedInClient(fake).logger.list();
    expect(result.ids).toEqual(['0000a1b2', 'deadbeef']);
    expect([result.oldest, result.newest, result.current]).toEqual(['0000a1b2', 'deadbeef', 'deadbef0']);
  });

  // verifies: REQ-SYS-010
  it('accepts an empty page (an offset past the end)', async () => {
    const fake = loginDevice().on('GET', '/api/logger/list/5', { body: { offset: 5, total: 5, listed: 0, id: [], current: '0000a1b2' } });
    expect(await loggedInClient(fake).logger.list({ offset: 5 })).toEqual({ offset: 5, total: 5, listed: 0, ids: [], current: '0000a1b2' });
  });

  // verifies: REQ-SYS-010, REQ-API-005
  it.each([
    ['offset', { offset: -1 }],
    ['offset', { offset: 1.5 }],
    ['offset', { offset: '3' }],
    ['offset', { offset: Number.NaN }],
    ['offset', { offset: 1_000_000_000 }],
    ['offset', { offset: 2 ** 53 }],
    ['limit', { limit: 0 }],
    ['limit', { limit: -1 }],
    ['limit', { limit: 2.5 }],
    ['limit', { limit: '10' }],
    ['limit', { limit: 1_000_000_000 }],
    ['limit', { offset: 0, limit: Number.POSITIVE_INFINITY }],
  ])('refuses %s in %j with HemValidationError and no request', async (parameter, params) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).logger.list(params as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-010
  it.each([
    ['an id of 7 digits', { id: ['0000a1b'] }],
    ['an id that is not hex', { id: ['zzzzzzzz'] }],
    ['an id that is a number', { id: [7] }],
    ['a current id of 9 digits', { current: '0000a1b20' }],
    ['an oldest id that is a number', { oldest: 1 }],
    ['no listed', { listed: undefined }],
    ['no offset', { offset: undefined }],
    ['a listed that is not an integer', { listed: 1.5 }],
  ])('raises HemProtocolError for %s', async (_, change) => {
    const fake = loginDevice().on('GET', '/api/logger/list', page(change));
    await expect(loggedInClient(fake).logger.list()).rejects.toThrow(HemProtocolError);
  });

  // verifies: REQ-API-011
  it('raises HemUnsupportedError for a 404 naming mass-storage hardware and the allocation failure, keeping the status and the cause', async () => {
    const fake = loginDevice().on('GET', '/api/logger/list', { status: 404 }).on('GET', '/api/logger/list/2', { status: 404 }).on('GET', '/api/logger/list/2/1', { status: 404 });
    const client = loggedInClient(fake);
    for (const call of [() => client.logger.list(), () => client.logger.list({ offset: 2 }), () => client.logger.list({ offset: 2, limit: 1 })]) {
      const error = await call().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HemUnsupportedError);
      expect((error as HemUnsupportedError).status).toBe(404);
      expect((error as HemUnsupportedError).message).toMatch(/mass-storage hardware.*allocate/);
      expect((error as HemUnsupportedError).cause).toBeInstanceOf(HemDeviceError);
    }
  });

  // verifies: REQ-SYS-010
  it('raises HemDeviceStateError for 409 with its meaning', async () => {
    const fake = loginDevice().on('GET', '/api/logger/list/0/1', { status: 409 });
    const error = await loggedInClient(fake).logger.list({ limit: 1 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as Error).message).toMatch(/not initialised/);
  });
});

describe('logger.download', () => {
  const CONTENT = new TextEncoder().encode('# Encedo nGINE FW v1.3.1\r\n0|62324f16|0|0|v2|AAAA|BBBB\r\n1|62324f16|1|0|||CCCC\r\n');

  // verifies: REQ-SYS-011, REQ-AUTH-005
  it('sends GET /api/logger/{file} with the id in lower case and scope logger:get', async () => {
    const fake = loginDevice().on('GET', '/api/logger/0000a1b2', { body: CONTENT, headers: { 'content-type': 'text/plain' } });
    const file = await loggedInClient(fake).logger.download('0000A1B2');
    expect(file.id).toBe('0000a1b2');
    expect(loginScopes(fake)).toEqual(['logger:get']);
    const [request] = operationRequests(fake);
    expect(request?.method).toBe('GET');
    expect(request?.url.href).toBe('https://my.ence.do/api/logger/0000a1b2');
    expect(Object.keys(request?.headers ?? {})).toEqual(['authorization']);
  });

  // verifies: REQ-SYS-011, REQ-API-004
  it('returns the body bytes unmodified (CRLF kept), a text view, and the content type', async () => {
    const raw = Uint8Array.from([0x30, 0x7c, 0xff, 0x0a, 0x00, 0x7c]); // not valid UTF-8, not JSON: returned as is
    const fake = loginDevice()
      .on('GET', '/api/logger/0000a1b2', { body: CONTENT, headers: { 'content-type': 'text/plain', 'content-length': String(CONTENT.length) } })
      .on('GET', '/api/logger/0000a1b3', { body: raw });
    const client = loggedInClient(fake);
    const text = await client.logger.download('0000a1b2');
    expect(text.bytes).toEqual(CONTENT);
    expect(text.text()).toBe('# Encedo nGINE FW v1.3.1\r\n0|62324f16|0|0|v2|AAAA|BBBB\r\n1|62324f16|1|0|||CCCC\r\n');
    expect(text.contentType).toBe('text/plain');
    const binary = await client.logger.download('0000a1b3');
    expect(binary.bytes).toEqual(raw);
    expect(binary.contentType).toBeUndefined();
  });

  // verifies: REQ-SYS-011
  it('returns an empty file as empty bytes', async () => {
    const fake = loginDevice().on('GET', '/api/logger/0000a1b2', { status: 200, headers: { 'content-length': '0' } });
    const file = await loggedInClient(fake).logger.download('0000a1b2');
    expect(file.bytes).toEqual(new Uint8Array());
    expect(file.text()).toBe('');
  });

  // verifies: REQ-SYS-011
  it('raises HemProtocolError for a body shorter than the announced Content-Length (an I/O error cut it; OAS 8299-8303)', async () => {
    const fake = loginDevice().on('GET', '/api/logger/0000a1b2', { body: CONTENT.subarray(0, 40), headers: { 'content-type': 'text/plain', 'content-length': String(CONTENT.length) } });
    const error = await loggedInClient(fake).logger.download('0000a1b2').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toContain(`40 of ${CONTENT.length} bytes`);
    expect((error as HemProtocolError).operation).toBe('logger.download');
  });

  // verifies: REQ-SYS-011
  it('returns the body when no Content-Length was announced, or a content coding makes the lengths incomparable', async () => {
    const fake = loginDevice()
      .on('GET', '/api/logger/0000a1b2', { body: CONTENT })
      .on('GET', '/api/logger/0000a1b3', { body: CONTENT, headers: { 'content-length': '5', 'content-encoding': 'gzip' } });
    const client = loggedInClient(fake);
    expect((await client.logger.download('0000a1b2')).bytes).toEqual(CONTENT);
    expect((await client.logger.download('0000a1b3')).bytes).toEqual(CONTENT);
  });

  // verifies: REQ-SYS-011, REQ-API-005
  it.each(['', '0000a1b', '0000a1b20', 'zzzzzzzz', '../key', 7])('refuses file id %j with HemValidationError and no request', async (id) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).logger.download(id as string).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('file');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-011
  it('raises HemDeviceStateError for 409 naming the file of the current session (OAS 8329)', async () => {
    const fake = loginDevice().on('GET', '/api/logger/0000a1b2', { status: 409 });
    const error = await loggedInClient(fake).logger.download('0000a1b2').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as Error).message).toMatch(/current session, open for writing/);
    expect((error as HemDeviceStateError).status).toBe(409);
  });

  // verifies: REQ-API-011
  it('raises HemUnsupportedError for a 404 whose message names both causes', async () => {
    const fake = loginDevice().on('GET', '/api/logger/0000a1b2', { status: 404 });
    const error = await loggedInClient(fake).logger.download('0000a1b2').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemUnsupportedError);
    expect((error as HemUnsupportedError).message).toMatch(/mass-storage hardware/);
    expect((error as HemUnsupportedError).message).toMatch(/no log file with this id/);
    expect((error as HemUnsupportedError).status).toBe(404);
  });
});

describe('mass-storage-only mapping', () => {
  // verifies: REQ-API-011
  it('leaves a 404 of an operation that exists on every build alone', async () => {
    const fake = loginDevice().on('GET', '/api/logger/key', { status: 404 });
    const error = await loggedInClient(fake).logger.key().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceError);
    expect(error).not.toBeInstanceOf(HemUnsupportedError);
  });

  // verifies: REQ-SYS-010, REQ-SYS-011, REQ-SYS-040
  it('is sent over an http: device URL (the logger operations are not TLS-only)', async () => {
    const challenge = bytes(32);
    const fake = loginDevice()
      .on('GET', '/api/logger/list', { body: { offset: 0, total: 0, listed: 0, id: [] } })
      .on('GET', `/api/logger/key/${bytesToBase64Url(challenge)}`, { body: { key: b64(KEY), nonce: b64(challenge), nonce_signed: b64(SIGNED) } });
    const client = loggedInClient(fake, { url: 'http://192.168.7.1' });
    await client.logger.list();
    await client.logger.keyChallenge(challenge);
    expect(operationRequests(fake).map((r) => r.url.href)).toEqual(['http://192.168.7.1/api/logger/list', `http://192.168.7.1/api/logger/key/${bytesToBase64Url(challenge)}`]);
  });
});
