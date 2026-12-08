// Random bytes, KDF output and HOTP / TOTP codes of firmware 1.3.1 (M4):
// bodies, paths, limits, the any-token and fresh-device postures of random, the
// reply checks, the verify outcomes, and the RFC 5869 / SP 800-108 / RFC 4226 /
// RFC 6238 vectors reproduced by a fake device that computes from the fields sent.
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RANDOM_BYTES,
  HemBadRequestError,
  HemClient,
  HemDeviceStateError,
  HemForbiddenError,
  HemNotFoundError,
  HemOperationFailedError,
  HemProtocolError,
  HemTlsRequiredError,
  HemValidationError,
  KDF_ALGORITHMS,
  type KdfParams,
  MAX_KDF_OUTPUT_BYTES,
  MAX_OTP_PERIOD_SECONDS,
  MAX_OTP_WINDOW,
  MAX_RANDOM_BYTES,
  MIN_KDF_OUTPUT_BYTES,
  MIN_OTP_PERIOD_SECONDS,
  OTP_MODES,
  type OtpParams,
  type OtpVerifyParams,
} from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch, type RecordedRequest } from '../support/fake-fetch.js';
import { claimsOf } from '../support/login.js';
import { loginVector as v } from '../support/vectors.js';

const KID = '00112233445566778899aabbccddeeff';
const OTHER_KID = 'fedcba9876543210fedcba9876543210';
const bytes = (length: number, fill = 0x41): Uint8Array => new Uint8Array(length).fill(fill);
const b64 = (data: Uint8Array): string => btoa(String.fromCharCode(...data));
const unb64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const enc = (text: string): Uint8Array => new TextEncoder().encode(text);
const hex = (text: string): Uint8Array => Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
const toHex = (data: Uint8Array): string => [...data].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const bearers = (fake: FakeFetch): (string | undefined)[] =>
  operationRequests(fake)
    .filter((r) => r.path !== '/api/system/status')
    .map((r) => r.headers['authorization']?.replace('Bearer ', ''));

/** Everything an error exposes, as text: message, JSON form, properties, stack, body, cause. */
function exposed(error: unknown): string[] {
  const e = error as HemProtocolError;
  return [e.message, JSON.stringify(e), JSON.stringify(Object.entries(e)), String(e.stack), JSON.stringify(e.body ?? null), String(e.bodyText ?? ''), String(e.cause ?? '')];
}

/** The error is a HemProtocolError that carries neither `secret` nor its base64 text, and no body or cause. */
function expectSecretFree(error: unknown, secrets: readonly string[]): void {
  expect(error).toBeInstanceOf(HemProtocolError);
  for (const text of exposed(error)) for (const secret of secrets) expect(text).not.toContain(secret);
  const e = error as HemProtocolError;
  expect(e.body).toBeUndefined();
  expect(e.bodyText).toBeUndefined();
  expect(e.cause).toBeUndefined();
}

// ----- random -----

/** A login device that reports itself initialised: the status probe of a fresh-device operation finds it so (REQ-SYS-017). */
const initialisedDevice = (): FakeFetch => loginDevice().always('GET', '/api/system/status', { body: { inited: true } });

/** A device answering `GET /api/crypto/random[/<n>]` with n bytes (32 without a length) of 0x2a. */
function randomDevice(fake = initialisedDevice()): FakeFetch {
  return fake.always('GET', /^\/api\/crypto\/random/, (request) => {
    const n = request.path === '/api/crypto/random' ? 32 : Number(request.path.slice('/api/crypto/random/'.length));
    return { body: { rnd: b64(bytes(n, 0x2a)) } };
  });
}

describe('crypto.random', () => {
  // verifies: REQ-OPS-017
  it('without a length sends GET /api/crypto/random and returns the 32 decoded bytes', async () => {
    const fake = randomDevice();
    const result = await loggedInClient(fake).crypto.random();
    expect(DEFAULT_RANDOM_BYTES).toBe(32);
    expect(result).toEqual(bytes(32, 0x2a));
    const [request] = operationRequests(fake).filter((r) => r.path.startsWith('/api/crypto/'));
    expect(request?.method).toBe('GET');
    expect(request?.url.href).toBe('https://my.ence.do/api/crypto/random');
    expect(request?.body).toBeUndefined();
  });

  // verifies: REQ-OPS-017
  it.each([1, 7, 32, 64, 1000, 8192])('with length %i sends GET /api/crypto/random/<n> in decimal without leading zeros and returns n bytes', async (n) => {
    const fake = randomDevice();
    const result = await loggedInClient(fake).crypto.random(n);
    expect(result).toEqual(bytes(n, 0x2a));
    const paths = operationRequests(fake).map((r) => r.path).filter((path) => path.startsWith('/api/crypto/'));
    expect(paths).toEqual([`/api/crypto/random/${n}`]);
    expect(MAX_RANDOM_BYTES).toBe(8192);
  });

  // verifies: REQ-OPS-017, REQ-API-005
  it.each([0, -1, 8193, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '32', null, 2 ** 53])('refuses the length %s with HemValidationError and zero fetch calls', async (length) => {
    const fake = randomDevice();
    const error = await loggedInClient(fake).crypto.random(length as number).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('length');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-OPS-017, REQ-AUTH-030
  it('sends a cached token of another scope and performs no login of its own', async () => {
    const fake = randomDevice().always('POST', '/api/crypto/hmac/hash', { body: { mac: 'AQ==' } });
    const client = loggedInClient(fake);
    await client.crypto.hmac({ kid: KID, msg: bytes(1) });
    await client.crypto.random(16);
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    const sent = bearers(fake);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toBe(sent[0]);
    expect(claimsOf(sent[1] as string)['scope']).toBe(`keymgmt:use:${KID}`);
  });

  // verifies: REQ-OPS-017, REQ-AUTH-030
  it('with an empty cache on an initialised device logs in once for keymgmt:list', async () => {
    const fake = randomDevice();
    const client = loggedInClient(fake);
    await client.crypto.random();
    await client.crypto.random(8);
    expect(loginScopes(fake)).toEqual(['keymgmt:list']);
    // The cached token skips the probe the second time.
    expect(fake.requestsTo('GET', '/api/system/status')).toHaveLength(1);
  });

  // verifies: REQ-OPS-017, REQ-SYS-017
  it.each([
    ['with a passphrase', { passphrase: v.passphrase }],
    ['without credentials', { passphrase: undefined }],
  ])('on a device that reports itself not initialised goes without an Authorization header and without a login (%s)', async (_what, credentials) => {
    const fake = randomDevice(new FakeFetch()).always('GET', '/api/system/status', { body: { inited: false } });
    const client = new HemClient({ url: 'https://my.ence.do', fetch: fake.fetch, now: () => v.iat * 1000, checkinRelay: null, ...credentials });
    expect(await client.crypto.random(24)).toEqual(bytes(24, 0x2a));
    expect(fake.requestsTo('POST', '/api/auth/token')).toHaveLength(0);
    const random = fake.requestsTo('GET', '/api/crypto/random/24');
    expect(random).toHaveLength(1);
    expect(random[0]?.headers['authorization']).toBeUndefined();
  });

  // verifies: REQ-OPS-017, REQ-NET-003
  it('is refused over plain HTTP before any request', async () => {
    const fake = randomDevice();
    await expect(loggedInClient(fake, { url: 'http://192.168.7.1' }).crypto.random()).rejects.toThrow(HemTlsRequiredError);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-OPS-017
  it('a 409 (self-test failure state or busy) raises HemDeviceStateError', async () => {
    const fake = initialisedDevice().on('GET', '/api/crypto/random', { status: 409 });
    await expect(loggedInClient(fake).crypto.random()).rejects.toThrow(HemDeviceStateError);
  });

  // verifies: REQ-OPS-017, REQ-API-009
  it.each([
    ['31 bytes for the default 32', undefined, bytes(31, 0x5a)],
    ['33 bytes for the default 32', undefined, bytes(33, 0x5a)],
    ['15 bytes for 16', 16, bytes(15, 0x5a)],
    ['17 bytes for 16', 16, bytes(17, 0x5a)],
  ])('a reply of %s raises HemProtocolError carrying neither the bytes nor their base64 text', async (_what, length, reply) => {
    const fake = initialisedDevice().always('GET', /^\/api\/crypto\/random/, { body: { rnd: b64(reply) } });
    const error = await loggedInClient(fake).crypto.random(length).catch((e: unknown) => e);
    expectSecretFree(error, [b64(reply)]);
    expect((error as HemProtocolError).message).toMatch(/rnd/);
  });
});

// ----- KDF -----

/** The stored HMAC key of the fake KDF device: RFC 5869 test case 1's IKM. */
const KDF_KEY = hex('0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b');

async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', key as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data as BufferSource));
}

/** A 32-bit big-endian integer. */
const be32 = (value: number): Uint8Array => Uint8Array.from([value >>> 24, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]);

/** SP 800-108r1 counter mode with HMAC-SHA256: K(i) = HMAC(key, [i]32 || info || [L]32) (OAS 12377-12385). */
async function sp800108(key: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const out: number[] = [];
  for (let i = 1; out.length < length; i++) out.push(...(await hmacSha256(key, Uint8Array.from([...be32(i), ...info, ...be32(length * 8)]))));
  return Uint8Array.from(out.slice(0, length));
}

/** A KDF device holding {@link KDF_KEY} as a SHA2-256 key: it computes HKDF or SP 800-108 from the fields sent. */
function kdfDevice(): FakeFetch {
  return loginDevice().always('POST', '/api/crypto/kdf', async (request: RecordedRequest) => {
    const body = request.json() as { alg: string; len: number; salt?: string; info?: string };
    const salt = body.salt === undefined ? new Uint8Array(0) : unb64(body.salt);
    const info = body.info === undefined ? new Uint8Array(0) : unb64(body.info);
    let okm: Uint8Array;
    if (body.alg === 'HKDF') {
      const ikm = await crypto.subtle.importKey('raw', KDF_KEY as BufferSource, 'HKDF', false, ['deriveBits']);
      okm = new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource }, ikm, body.len * 8));
    } else okm = await sp800108(KDF_KEY, info, body.len);
    return { body: { okm: b64(okm) } };
  });
}

describe('crypto.kdf', () => {
  // verifies: REQ-OPS-018, REQ-AUTH-005
  it('posts {kid, alg, len, salt, info} with scope keymgmt:use:<kid>; the output is RFC 5869 test case 1', async () => {
    const fake = kdfDevice();
    const salt = hex('000102030405060708090a0b0c');
    const info = hex('f0f1f2f3f4f5f6f7f8f9');
    const okm = await loggedInClient(fake).crypto.kdf({ kid: KID.toUpperCase(), alg: 'HKDF', length: 42, salt, info });
    expect(toHex(okm)).toBe('3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865');
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    const [request] = operationRequests(fake);
    expect(request?.method).toBe('POST');
    expect(request?.url.href).toBe('https://my.ence.do/api/crypto/kdf');
    expect(request?.json()).toEqual({ kid: KID, alg: 'HKDF', len: 42, salt: b64(salt), info: b64(info) });
  });

  // verifies: REQ-OPS-018
  it('sends only the fields given: HKDF without salt and info is {kid, alg, len}', async () => {
    const fake = kdfDevice();
    const okm = await loggedInClient(fake).crypto.kdf({ kid: KID, alg: 'HKDF', length: MIN_KDF_OUTPUT_BYTES });
    expect(okm).toHaveLength(16);
    expect(operationRequests(fake)[0]?.json()).toEqual({ kid: KID, alg: 'HKDF', len: 16 });
  });

  // verifies: REQ-OPS-018
  it.each([16, 32, 64, 128])('SP800-108 with %i bytes is K(1) || K(2) … of the counter-mode formula over the info sent', async (length) => {
    const fake = kdfDevice();
    const info = Uint8Array.from([...enc('label'), 0, ...enc('context')]);
    const okm = await loggedInClient(fake).crypto.kdf({ kid: KID, alg: 'SP800-108', length, info });
    expect(operationRequests(fake)[0]?.json()).toEqual({ kid: KID, alg: 'SP800-108', len: length, info: b64(info) });
    expect(toHex(okm)).toBe(toHex(await sp800108(KDF_KEY, info, length)));
    // One block is the HMAC of [1]32 || info || [L]32, which crypto.hmac reproduces on a device (REQ-OPS-001).
    if (length === 32) expect(toHex(okm)).toBe(toHex(await hmacSha256(KDF_KEY, Uint8Array.from([...be32(1), ...info, ...be32(256)]))));
  });

  // verifies: REQ-OPS-018, REQ-API-005, REQ-API-019
  it.each([
    ['an unknown algorithm', { alg: 'HKDF-SHA256' }, 'alg'],
    ['a lower-case algorithm', { alg: 'hkdf' }, 'alg'],
    ['a length of 15', { length: 15 }, 'length'],
    ['a length of 129', { length: 129 }, 'length'],
    ['a fractional length', { length: 32.5 }, 'length'],
    ['a length given as text', { length: '32' }, 'length'],
    ['a missing length', { length: undefined }, 'length'],
    ['an empty salt', { salt: new Uint8Array(0) }, 'salt'],
    ['a salt of 129 bytes', { salt: bytes(129) }, 'salt'],
    ['a salt that is not bytes', { salt: 'salt' }, 'salt'],
    ['a salt with SP800-108', { alg: 'SP800-108', salt: bytes(1) }, 'salt'],
    ['an empty info', { info: new Uint8Array(0) }, 'info'],
    ['an info of 129 bytes', { info: bytes(129) }, 'info'],
    ['an info starting with encedo-', { info: enc('encedo-tenant') }, 'info'],
    ['an SP800-108 info starting with encedo-', { alg: 'SP800-108', info: enc('encedo-') }, 'info'],
    ['a kid that is not 32 hex characters', { kid: 'k' }, 'kid'],
  ])('refuses %s with HemValidationError and zero fetch calls', async (_what, change, parameter) => {
    const fake = kdfDevice();
    const params = { kid: KID, alg: 'HKDF', length: 32, ...change } as unknown as KdfParams;
    const error = await loggedInClient(fake).crypto.kdf(params).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-OPS-018
  it('accepts an info of "encedo" without the hyphen, 128-byte salt and info, and both algorithms', async () => {
    const fake = kdfDevice();
    const client = loggedInClient(fake);
    await client.crypto.kdf({ kid: KID, alg: 'HKDF', length: MAX_KDF_OUTPUT_BYTES, salt: bytes(128), info: enc('encedo') });
    await client.crypto.kdf({ kid: KID, alg: 'SP800-108', length: 32, info: bytes(128) });
    expect(KDF_ALGORITHMS).toEqual(['HKDF', 'SP800-108']);
    expect(operationRequests(fake)).toHaveLength(2);
  });

  // verifies: REQ-OPS-018, REQ-API-002
  it.each([
    [400, HemBadRequestError],
    [404, HemNotFoundError],
    [406, HemOperationFailedError],
    [409, HemDeviceStateError],
    [403, HemForbiddenError],
  ])('a %i raises %o', async (status, ErrorClass) => {
    const fake = loginDevice().on('POST', '/api/crypto/kdf', { status });
    const error = await loggedInClient(fake).crypto.kdf({ kid: KID, alg: 'HKDF', length: 32 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorClass);
    expect((error as HemBadRequestError).status).toBe(status);
  });

  // verifies: REQ-OPS-018, REQ-API-002, REQ-API-009
  it('a 400 of the kdf route keeps HemBadRequestError, its status and operation, and its message names the key type and a malformed request, no field', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/kdf', { status: 400 });
    const salt = enc('salt-value-in-the-request');
    const info = enc('info-value-in-the-request');
    const error = await loggedInClient(fake).crypto.kdf({ kid: KID, alg: 'HKDF', length: 32, salt, info }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemBadRequestError);
    const e = error as HemBadRequestError;
    expect(e.status).toBe(400);
    expect(e.operation).toBe('crypto.kdf');
    expect(e.message).toMatch(/^crypto\.kdf: HTTP 400 \(bad request\): /);
    expect(e.message).toContain('not an HMAC SHA2-256 / SHA2-384 / SHA2-512 key');
    expect(e.message).toContain('refused the request as malformed');
    // The 400 body is empty (OAS 6829) and the call is sensitive: nothing of the request or a reply rides on the error.
    expect(e.body).toBeUndefined();
    expect(e.bodyText).toBeUndefined();
    for (const text of exposed(error)) for (const secret of [b64(salt), b64(info), 'okm', 'salt-value', 'info-value']) expect(text).not.toContain(secret);
  });

  // verifies: REQ-OPS-018
  it('a 400 of the kdf route with a body keeps the class and status the sensitive call gives it, plus the reading', async () => {
    const plain = await loggedInClient(loginDevice().on('POST', '/api/crypto/kdf', { status: 400, body: { okm: 'c2VjcmV0' } }))
      .crypto.kdf({ kid: KID, alg: 'HKDF', length: 32 })
      .catch((e: unknown) => e);
    expect(plain).toBeInstanceOf(HemBadRequestError);
    expect((plain as HemBadRequestError).body).toBeUndefined();
    expect((plain as HemBadRequestError).message).toContain('not an HMAC SHA2-256');
    for (const text of exposed(plain)) expect(text).not.toContain('c2VjcmV0');
  });

  // verifies: REQ-OPS-018
  it('a 400 of the login the kdf call runs keeps its own message', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/token', { status: 400 });
    const error = await loggedInClient(fake).crypto.kdf({ kid: KID, alg: 'HKDF', length: 32 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemBadRequestError);
    expect((error as HemBadRequestError).operation).not.toBe('crypto.kdf');
    expect((error as HemBadRequestError).message).not.toContain('HMAC SHA2');
  });

  // verifies: REQ-OPS-018
  it.each([404, 406, 409])('a %i of the kdf route keeps the plain message', async (status) => {
    const fake = loginDevice().on('POST', '/api/crypto/kdf', { status });
    const error = await loggedInClient(fake).crypto.kdf({ kid: KID, alg: 'HKDF', length: 32 }).catch((e: unknown) => e);
    expect((error as HemBadRequestError).status).toBe(status);
    expect((error as HemBadRequestError).message).toMatch(new RegExp(`^crypto\\.kdf: HTTP ${status} \\([^)]*\\)$`));
  });

  // verifies: REQ-OPS-018, REQ-API-009
  it.each([
    ['31 bytes for 32', 32, bytes(31, 0x5b)],
    ['33 bytes for 32', 32, bytes(33, 0x5b)],
  ])('a reply of %s raises HemProtocolError carrying neither the output nor its base64 text', async (_what, length, reply) => {
    const fake = loginDevice().on('POST', '/api/crypto/kdf', { body: { okm: b64(reply) } });
    expectSecretFree(await loggedInClient(fake).crypto.kdf({ kid: KID, alg: 'HKDF', length }).catch((e: unknown) => e), [b64(reply)]);
  });
});

// ----- OTP -----

/** The RFC 4226 Appendix D / RFC 6238 Appendix B SHA-1 seed, "12345678901234567890". */
const OTP_SEED = enc('12345678901234567890');

/** HOTP (RFC 4226 section 5.3) with HMAC-SHA1, through Web Crypto. */
async function hotp(seed: Uint8Array, counter: number, digits: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', seed as BufferSource, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const moving = new Uint8Array(8);
  new DataView(moving.buffer).setBigUint64(0, BigInt(counter));
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, moving));
  const offset = (mac[19] as number) & 0x0f;
  const binary = (((mac[offset] as number) & 0x7f) << 24) | ((mac[offset + 1] as number) << 16) | ((mac[offset + 2] as number) << 8) | (mac[offset + 3] as number);
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/**
 * An OTP device holding {@link OTP_SEED} as a SHA1 key: it computes the code or
 * checks it inside the window from the fields sent, as OAS 11808-11886 describes.
 */
function otpDevice(fake = loginDevice()): FakeFetch {
  return fake.always('POST', '/api/crypto/hmac/otp', async (request: RecordedRequest) => {
    const b = request.json() as { mode: string; digits?: number; period?: number; time?: number; counter?: number; code?: string; window?: number };
    const digits = b.digits ?? 6;
    const step = b.mode === 'TOTP' ? Math.floor((b.time ?? 59) / (b.period ?? 30)) : (b.counter as number);
    if (b.code === undefined) return { body: { code: await hotp(OTP_SEED, step, digits), step } };
    const window = b.window ?? 1;
    const candidates = b.mode === 'TOTP' ? Array.from({ length: 2 * window + 1 }, (_, i) => step - window + i).filter((s) => s >= 0) : Array.from({ length: window + 1 }, (_, i) => step + i);
    for (const candidate of candidates) if ((await hotp(OTP_SEED, candidate, digits)) === b.code) return { body: { verified: true, step: candidate } };
    return { body: { verified: false } };
  });
}

const RFC4226 = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
const RFC6238_SHA1 = [
  [59, '94287082'],
  [1111111109, '07081804'],
  [1111111111, '14050471'],
  [1234567890, '89005924'],
  [2000000000, '69279037'],
  [20000000000, '65353130'],
] as const;

describe('crypto.otpGenerate', () => {
  // verifies: REQ-OPS-019, REQ-AUTH-005
  it('HOTP: posts {kid, mode, counter} with scope keymgmt:use:<kid> and returns { code, step } — the RFC 4226 vectors', async () => {
    const fake = otpDevice();
    const client = loggedInClient(fake);
    for (const [counter, expected] of RFC4226.entries()) {
      expect(await client.crypto.otpGenerate({ kid: KID.toUpperCase(), mode: 'HOTP', counter })).toEqual({ code: expected, step: counter });
    }
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    const requests = operationRequests(fake);
    expect(requests[0]?.url.href).toBe('https://my.ence.do/api/crypto/hmac/otp');
    expect(requests[0]?.method).toBe('POST');
    expect(requests[3]?.json()).toEqual({ kid: KID, mode: 'HOTP', counter: 3 });
  });

  // verifies: REQ-OPS-019
  it.each(RFC6238_SHA1)('TOTP: time %i with 8 digits is the RFC 6238 SHA-1 vector %s; the body carries time and digits', async (time, expected) => {
    const fake = otpDevice();
    const result = await loggedInClient(fake).crypto.otpGenerate({ kid: KID, mode: 'TOTP', time, digits: 8 });
    expect(result).toEqual({ code: expected, step: Math.floor(time / 30) });
    expect(operationRequests(fake)[0]?.json()).toEqual({ kid: KID, mode: 'TOTP', digits: 8, time });
  });

  // verifies: REQ-OPS-019
  it('TOTP sends period when given, and nothing but {kid, mode} on the device clock; that step is not checked', async () => {
    const fake = otpDevice();
    const client = loggedInClient(fake);
    expect(await client.crypto.otpGenerate({ kid: KID, mode: 'TOTP', time: 120, period: 60 })).toEqual({ code: await hotp(OTP_SEED, 2, 6), step: 2 });
    // The fake device's clock reads 59 s.
    expect(await client.crypto.otpGenerate({ kid: KID, mode: 'TOTP' })).toEqual({ code: RFC4226[1], step: 1 });
    expect(operationRequests(fake).map((r) => r.json())).toEqual([
      { kid: KID, mode: 'TOTP', period: 60, time: 120 },
      { kid: KID, mode: 'TOTP' },
    ]);
    expect(OTP_MODES).toEqual(['TOTP', 'HOTP']);
    expect([MIN_OTP_PERIOD_SECONDS, MAX_OTP_PERIOD_SECONDS, MAX_OTP_WINDOW]).toEqual([15, 300, 10]);
  });

  // verifies: REQ-OPS-019, REQ-API-005
  it.each([
    ['a mode other than TOTP / HOTP', { mode: 'totp' }, 'mode'],
    ['no mode', { mode: undefined }, 'mode'],
    ['digits 7', { digits: 7 }, 'digits'],
    ['digits as text', { digits: '6' }, 'digits'],
    ['a period of 14', { mode: 'TOTP', period: 14 }, 'period'],
    ['a period of 301', { mode: 'TOTP', period: 301 }, 'period'],
    ['a fractional period', { mode: 'TOTP', period: 30.5 }, 'period'],
    ['a period with HOTP', { period: 30 }, 'period'],
    ['a negative time', { mode: 'TOTP', time: -1 }, 'time'],
    ['a time of 2^53', { mode: 'TOTP', time: 2 ** 53 }, 'time'],
    ['a fractional time', { mode: 'TOTP', time: 59.5 }, 'time'],
    ['a time with HOTP', { time: 59 }, 'time'],
    ['a counter with TOTP', { mode: 'TOTP', counter: 1 }, 'counter'],
    ['HOTP without a counter', { counter: undefined }, 'counter'],
    ['a negative counter', { counter: -1 }, 'counter'],
    ['a counter of 2^53', { counter: 2 ** 53 }, 'counter'],
    ['a fractional counter', { counter: 1.5 }, 'counter'],
    ['a counter as text', { counter: '1' }, 'counter'],
    ['a code (that is otpVerify)', { code: '123456' }, 'code'],
    ['a window (that is otpVerify)', { window: 1 }, 'window'],
    ['a kid that is not 32 hex characters', { kid: 'k' }, 'kid'],
  ])('refuses %s with HemValidationError and zero fetch calls', async (_what, change, parameter) => {
    const fake = otpDevice();
    const params = { kid: KID, mode: 'HOTP', counter: 0, ...change } as unknown as OtpParams;
    const error = await loggedInClient(fake).crypto.otpGenerate(params).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-OPS-019
  it('accepts the boundary values 0 and 2^53 - 1 for time and counter, periods 15 and 300, digits 6 and 8', async () => {
    const fake = loginDevice().always('POST', '/api/crypto/hmac/otp', (request) => {
      const b = request.json() as { mode: string; digits?: number; period?: number; time?: number; counter?: number };
      return { body: { code: '1'.repeat(b.digits ?? 6), step: b.mode === 'HOTP' ? b.counter : Math.floor((b.time as number) / (b.period ?? 30)) } };
    });
    const client = loggedInClient(fake);
    for (const params of [
      { kid: KID, mode: 'HOTP', counter: 0 },
      { kid: KID, mode: 'HOTP', counter: Number.MAX_SAFE_INTEGER, digits: 8 },
      { kid: KID, mode: 'TOTP', time: 0, period: 15 },
      { kid: KID, mode: 'TOTP', time: Number.MAX_SAFE_INTEGER, period: 300, digits: 6 },
    ] as OtpParams[]) {
      await client.crypto.otpGenerate(params);
    }
    expect(operationRequests(fake)).toHaveLength(4);
    expect(operationRequests(fake)[1]?.json()).toEqual({ kid: KID, mode: 'HOTP', digits: 8, counter: 9007199254740991 });
  });

  // verifies: REQ-OPS-019, REQ-API-009
  it.each([
    ['a 5-digit code for 6 digits', {}, { code: '28708', step: 1 }],
    ['a 7-digit code for 6 digits', {}, { code: '2870821', step: 1 }],
    ['a 6-digit code for 8 digits', { digits: 8 }, { code: '287082', step: 1 }],
    ['a code with a letter', {}, { code: '28708a', step: 1 }],
    ['a code as a number', {}, { code: 287082, step: 1 }],
    ['the HOTP step another counter', {}, { code: '287082', step: 2 }],
    ['the step 2^31 - 1 for the counter 2^31 (a firmware print overflow)', { counter: 2 ** 31 }, { code: '287082', step: 2 ** 31 - 1 }],
    ['a negative step', {}, { code: '287082', step: -1 }],
    ['a fractional step', {}, { code: '287082', step: 1.5 }],
    ['the step as text', {}, { code: '287082', step: '1' }],
    ['no step', {}, { code: '287082' }],
  ])('a HOTP reply with %s raises HemProtocolError that does not carry the code', async (_what, change, reply) => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/otp', { body: reply });
    const error = await loggedInClient(fake).crypto.otpGenerate({ kid: KID, mode: 'HOTP', counter: 1, ...change } as OtpParams).catch((e: unknown) => e);
    expectSecretFree(error, [String(reply.code)]);
  });

  // verifies: REQ-OPS-019
  it('a TOTP reply with time is checked against floor(time / period); on the device clock any step is taken', async () => {
    const wrong = loginDevice().on('POST', '/api/crypto/hmac/otp', { body: { code: '287082', step: 3 } });
    const error = await loggedInClient(wrong).crypto.otpGenerate({ kid: KID, mode: 'TOTP', time: 120, period: 60 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as HemProtocolError).message).toMatch(/not the requested step 2/);
    const clock = loginDevice().on('POST', '/api/crypto/hmac/otp', { body: { code: '287082', step: 59_321_000 } });
    expect(await loggedInClient(clock).crypto.otpGenerate({ kid: KID, mode: 'TOTP' })).toEqual({ code: '287082', step: 59_321_000 });
  });

  // verifies: REQ-OPS-019, REQ-API-002
  it('a 409 to TOTP without time raises HemDeviceStateError naming the unset device clock and the remedies', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/otp', { status: 409 });
    const error = await loggedInClient(fake).crypto.otpGenerate({ kid: KID, mode: 'TOTP' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as HemDeviceStateError).status).toBe(409);
    expect((error as HemDeviceStateError).message).toMatch(/device clock/);
    expect((error as HemDeviceStateError).message).toMatch(/system\.checkin\(\)/);
    expect((error as HemDeviceStateError).message).toMatch(/pass time/);
  });

  // verifies: REQ-OPS-019
  it.each([
    ['TOTP with time', { mode: 'TOTP', time: 59 }],
    ['HOTP', { mode: 'HOTP', counter: 1 }],
  ])('a 409 to %s keeps the plain device-state message', async (_what, params) => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/otp', { status: 409 });
    const error = await loggedInClient(fake).crypto.otpGenerate({ kid: KID, ...params } as OtpParams).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as HemDeviceStateError).message).not.toMatch(/device clock/);
  });

  // verifies: REQ-OPS-019
  it('a 409 of the login a TOTP call runs keeps its own message', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/token', { status: 409 });
    const error = await loggedInClient(fake).crypto.otpGenerate({ kid: KID, mode: 'TOTP' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as HemDeviceStateError).message).not.toMatch(/device clock/);
  });

  // verifies: REQ-OPS-019, REQ-API-002
  it.each([
    [400, HemBadRequestError],
    [404, HemNotFoundError],
    [406, HemOperationFailedError],
    [403, HemForbiddenError],
  ])('a %i raises %o', async (status, ErrorClass) => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/otp', { status });
    const error = await loggedInClient(fake).crypto.otpGenerate({ kid: KID, mode: 'HOTP', counter: 0 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorClass);
    expect((error as HemBadRequestError).status).toBe(status);
  });

  // verifies: REQ-OPS-019, REQ-API-002
  it('a 400 of the OTP route keeps HemBadRequestError, its status and operation, and its message names a key that is not SHA1', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/otp', { status: 400 });
    const error = await loggedInClient(fake).crypto.otpGenerate({ kid: KID, mode: 'HOTP', counter: 0 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemBadRequestError);
    const e = error as HemBadRequestError;
    expect(e.status).toBe(400);
    expect(e.operation).toBe('crypto.otpGenerate');
    expect(e.message).toMatch(/^crypto\.otpGenerate: HTTP 400 \(bad request\): /);
    expect(e.message).toContain('not a SHA1 key');
    expect(e.message).not.toMatch(/device clock/);
  });

  // verifies: REQ-OPS-019
  it('a 400 of the login an OTP call runs keeps its own message; a 404 or 406 of the route keeps the plain one', async () => {
    const login = await loggedInClient(new FakeFetch().on('GET', '/api/auth/token', { status: 400 }))
      .crypto.otpGenerate({ kid: KID, mode: 'HOTP', counter: 0 })
      .catch((e: unknown) => e);
    expect(login).toBeInstanceOf(HemBadRequestError);
    expect((login as HemBadRequestError).operation).not.toBe('crypto.otpGenerate');
    expect((login as HemBadRequestError).message).not.toContain('SHA1');
    for (const status of [404, 406]) {
      const error = await loggedInClient(loginDevice().on('POST', '/api/crypto/hmac/otp', { status }))
        .crypto.otpGenerate({ kid: KID, mode: 'HOTP', counter: 0 })
        .catch((e: unknown) => e);
      expect((error as HemBadRequestError).message).toMatch(new RegExp(`^crypto\\.otpGenerate: HTTP ${status} \\([^)]*\\)$`));
    }
  });

  // verifies: REQ-OPS-019, REQ-NET-003
  it('is refused over plain HTTP before any request', async () => {
    const fake = otpDevice();
    await expect(loggedInClient(fake, { url: 'http://192.168.7.1' }).crypto.otpGenerate({ kid: KID, mode: 'HOTP', counter: 0 })).rejects.toThrow(HemTlsRequiredError);
    expect(fake.requests).toHaveLength(0);
  });
});

describe('crypto.otpVerify', () => {
  // verifies: REQ-OPS-020
  it('posts the request plus code (and window only when given) and returns { verified: true, step } for a match', async () => {
    const fake = otpDevice();
    const client = loggedInClient(fake);
    expect(await client.crypto.otpVerify({ kid: KID.toUpperCase(), mode: 'HOTP', counter: 4, code: RFC4226[4] as string })).toEqual({ verified: true, step: 4 });
    expect(await client.crypto.otpVerify({ kid: KID, mode: 'TOTP', time: 59, digits: 8, code: '94287082', window: 0 })).toEqual({ verified: true, step: 1 });
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    expect(operationRequests(fake).map((r) => r.json())).toEqual([
      { kid: KID, mode: 'HOTP', counter: 4, code: RFC4226[4] },
      { kid: KID, mode: 'TOTP', digits: 8, time: 59, code: '94287082', window: 0 },
    ]);
  });

  // verifies: REQ-OPS-020
  it('the code of counter c + 1 checked at c is false with window 0 and true with step c + 1 with window 1; a wrong code is false without a step', async () => {
    const client = loggedInClient(otpDevice());
    const next = RFC4226[6] as string;
    expect(await client.crypto.otpVerify({ kid: KID, mode: 'HOTP', counter: 5, code: next, window: 0 })).toEqual({ verified: false });
    expect(await client.crypto.otpVerify({ kid: KID, mode: 'HOTP', counter: 5, code: next, window: 1 })).toEqual({ verified: true, step: 6 });
    const wrong = await client.crypto.otpVerify({ kid: KID, mode: 'HOTP', counter: 5, code: '000000' });
    expect(wrong).toEqual({ verified: false });
    expect('step' in wrong).toBe(false);
  });

  // verifies: REQ-OPS-020
  it('TOTP looks behind and ahead: the codes of T - 1 and T + 1 match with window 1', async () => {
    const client = loggedInClient(otpDevice());
    const t = 1111111109;
    const step = Math.floor(t / 30);
    for (const target of [step - 1, step + 1]) {
      expect(await client.crypto.otpVerify({ kid: KID, mode: 'TOTP', time: t, code: await hotp(OTP_SEED, target, 6) })).toEqual({ verified: true, step: target });
    }
  });

  // verifies: REQ-OPS-020, REQ-OPS-004
  it.each([
    ['true without a step', { verified: true }],
    ['true with a null step', { verified: true, step: null }],
    ['true with a step below the HOTP counter', { verified: true, step: 9 }],
    ['true with a step past counter + window', { verified: true, step: 12 }],
    ['true with a fractional step', { verified: true, step: 10.5 }],
    ['verified missing', { step: 10 }],
    ['verified as text', { verified: 'true', step: 10 }],
    ['verified as 1', { verified: 1, step: 10 }],
  ])('a reply with %s raises HemProtocolError', async (_what, reply) => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/otp', { body: reply });
    const error = await loggedInClient(fake).crypto.otpVerify({ kid: KID, mode: 'HOTP', counter: 10, code: '123456' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    // The request carried the code: no error of this call carries a body (REQ-API-009).
    expect((error as HemProtocolError).body).toBeUndefined();
    for (const text of exposed(error)) expect(text).not.toContain('123456');
  });

  // verifies: REQ-OPS-020
  it.each([
    ['T - window - 1', 98, false],
    ['T - window', 99, true],
    ['T + window', 103, true],
    ['T + window + 1', 104, false],
  ])('a TOTP match at %s (T = 101, window 2) is %s', async (_what, step, inside) => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/otp', { body: { verified: true, step } });
    const outcome = await loggedInClient(fake)
      .crypto.otpVerify({ kid: KID, mode: 'TOTP', time: 101 * 30, code: '123456', window: 2 })
      .then((r) => r, (e: unknown) => e);
    if (inside) expect(outcome).toEqual({ verified: true, step });
    else expect(outcome).toBeInstanceOf(HemProtocolError);
  });

  // verifies: REQ-OPS-020
  it('the TOTP window stops at step 0, and on the device clock any non-negative step of a match is taken', async () => {
    const zero = loginDevice().on('POST', '/api/crypto/hmac/otp', { body: { verified: true, step: 0 } });
    expect(await loggedInClient(zero).crypto.otpVerify({ kid: KID, mode: 'TOTP', time: 0, code: '123456', window: 10 })).toEqual({ verified: true, step: 0 });
    const clock = loginDevice().on('POST', '/api/crypto/hmac/otp', { body: { verified: true, step: 59_321_000 } });
    expect(await loggedInClient(clock).crypto.otpVerify({ kid: KID, mode: 'TOTP', code: '123456' })).toEqual({ verified: true, step: 59_321_000 });
  });

  // verifies: REQ-OPS-020
  it('false with a stray step is false, without the step', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/otp', { body: { verified: false, step: 3 } });
    expect(await loggedInClient(fake).crypto.otpVerify({ kid: KID, mode: 'HOTP', counter: 3, code: '123456' })).toEqual({ verified: false });
  });

  // verifies: REQ-OPS-020, REQ-OPS-004
  it.each([
    [400, HemBadRequestError],
    [404, HemNotFoundError],
    [406, HemOperationFailedError],
    [409, HemDeviceStateError],
  ])('a %i raises %o, never false', async (status, ErrorClass) => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/otp', { status });
    await expect(loggedInClient(fake).crypto.otpVerify({ kid: KID, mode: 'HOTP', counter: 0, code: '123456' })).rejects.toThrow(ErrorClass);
  });

  // verifies: REQ-OPS-020, REQ-API-002, REQ-API-009
  it('a 400 of the OTP route keeps HemBadRequestError, its status and operation, and its message names a key that is not SHA1 and carries no code', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/otp', { status: 400 });
    const error = await loggedInClient(fake).crypto.otpVerify({ kid: KID, mode: 'HOTP', counter: 0, code: '987654' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemBadRequestError);
    const e = error as HemBadRequestError;
    expect(e.status).toBe(400);
    expect(e.operation).toBe('crypto.otpVerify');
    expect(e.message).toContain('not a SHA1 key');
    for (const text of exposed(error)) expect(text).not.toContain('987654');
  });

  // verifies: REQ-OPS-020
  it('a 400 of the login an OTP check runs keeps its own message', async () => {
    const fake = new FakeFetch().on('GET', '/api/auth/token', { status: 400 });
    const error = await loggedInClient(fake).crypto.otpVerify({ kid: KID, mode: 'HOTP', counter: 0, code: '987654' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemBadRequestError);
    expect((error as HemBadRequestError).message).not.toContain('SHA1');
  });

  // verifies: REQ-OPS-020
  it('a 409 to a TOTP check on the device clock names the unset clock', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/otp', { status: 409 });
    const error = await loggedInClient(fake).crypto.otpVerify({ kid: KID, mode: 'TOTP', code: '123456' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as Error).message).toMatch(/device clock/);
  });

  // verifies: REQ-OPS-020, REQ-API-005
  it.each([
    ['a 5-digit code', { code: '12345' }, 'code'],
    ['a 7-digit code', { code: '1234567' }, 'code'],
    ['an 8-digit code for 6 digits', { code: '12345678' }, 'code'],
    ['a 6-digit code for 8 digits', { digits: 8, code: '123456' }, 'code'],
    ['a code with a letter', { code: '12345a' }, 'code'],
    ['a code with a space', { code: '12345 ' }, 'code'],
    ['a code of full-width digits', { code: '１２３４５６' }, 'code'],
    ['a code as a number', { code: 123456 }, 'code'],
    ['no code', { code: undefined }, 'code'],
    ['a window of 11', { window: 11 }, 'window'],
    ['a negative window', { window: -1 }, 'window'],
    ['a fractional window', { window: 0.5 }, 'window'],
    ['a period with HOTP', { period: 30 }, 'period'],
    ['HOTP without a counter', { counter: undefined }, 'counter'],
    ['digits 10', { digits: 10 }, 'digits'],
  ])('refuses %s with HemValidationError and zero fetch calls', async (_what, change, parameter) => {
    const fake = otpDevice();
    const params = { kid: KID, mode: 'HOTP', counter: 0, code: '123456', ...change } as unknown as OtpVerifyParams;
    const error = await loggedInClient(fake).crypto.otpVerify(params).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-OPS-020
  it('accepts a code with leading zeros and windows 0 and 10', async () => {
    const client = loggedInClient(otpDevice());
    expect(await client.crypto.otpVerify({ kid: KID, mode: 'TOTP', time: 1111111109, digits: 8, code: '07081804', window: 0 })).toEqual({ verified: true, step: 37037036 });
    expect(await client.crypto.otpVerify({ kid: KID, mode: 'HOTP', counter: 0, code: RFC4226[9] as string, window: 10 })).toEqual({ verified: true, step: 9 });
  });
});

describe('secret replies of crypto.random, crypto.kdf and crypto.otpGenerate', () => {
  const SECRET = enc('EHEMTEST random kdf otp secret!!');
  const SECRET_B64 = b64(SECRET);
  const runs = [
    { name: 'random', path: '/api/crypto/random/32', method: 'GET', run: (c: HemClient) => c.crypto.random(32) },
    { name: 'kdf', path: '/api/crypto/kdf', method: 'POST', run: (c: HemClient) => c.crypto.kdf({ kid: OTHER_KID, alg: 'HKDF', length: 32 }) },
    { name: 'otpGenerate', path: '/api/crypto/hmac/otp', method: 'POST', run: (c: HemClient) => c.crypto.otpGenerate({ kid: OTHER_KID, mode: 'HOTP', counter: 0 }) },
  ];

  // verifies: REQ-API-009
  it.each(runs)('$name: a 200 reply without the required field carries none of the secret into the error', async ({ method, path, run }) => {
    // Every field but the required one holds the secret; the OTP reply lacks its step.
    const fake = initialisedDevice().on(method, path, { body: { secret: SECRET_B64, other: SECRET_B64, code: '73519420' } });
    expectSecretFree(await run(loggedInClient(fake)).catch((e: unknown) => e), [SECRET_B64, '73519420']);
  });

  // verifies: REQ-API-009
  it.each(runs)('$name: a non-JSON 200 reply carries none of the secret into the error', async ({ method, path, run }) => {
    const fake = initialisedDevice().on(method, path, { status: 200, body: `{"rnd":"${SECRET_B64}","okm":"${SECRET_B64}","code":"73519420"` });
    expectSecretFree(await run(loggedInClient(fake)).catch((e: unknown) => e), [SECRET_B64, '73519420']);
  });

  // verifies: REQ-API-009
  it.each(runs.slice(0, 2))('$name: an output that is not base64 carries none of it into the error', async ({ method, path, run }) => {
    const fake = initialisedDevice().on(method, path, { body: { rnd: `${SECRET_B64}*`, okm: `${SECRET_B64}*` } });
    expectSecretFree(await run(loggedInClient(fake)).catch((e: unknown) => e), [SECRET_B64]);
  });
});
