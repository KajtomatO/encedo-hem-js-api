// HMAC verify, ExDSA sign and verify (M2), and the fail-closed verify result shared by every verify
// operation (REQ-OPS-004): HMAC, ExDSA and ML-DSA verify.
import { describe, expect, it } from 'vitest';
import { CRYPTO_VERIFY } from '../../src/api/crypto.js';
import { readVerified } from '../../src/api/verify.js';
import {
  HemBadRequestError,
  HemDeviceError,
  HemDeviceStateError,
  HemError,
  HemForbiddenError,
  HemNotFoundError,
  HemOperationFailedError,
  HemOriginRejectedError,
  HemPayloadTooLargeError,
  HemProtocolError,
  HemTlsRequiredError,
  HemUnauthenticatedError,
  HemUnreachableError,
  HemValidationError,
  MAX_CONTEXT_BYTES,
  MAX_MAC_BYTES,
  SIGNATURE_ALGORITHMS,
  type SignParams,
  type VerifyParams,
} from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

const KID = '00112233445566778899aabbccddeeff';
const bytes = (length: number, fill = 0x41): Uint8Array => new Uint8Array(length).fill(fill);
const b64 = (data: Uint8Array): string => btoa(String.fromCharCode(...data));
const MSG = Uint8Array.from([1, 2, 3]);
const TRUE = { body: { verified: true } };
const FALSE = { body: { verified: false } };

function expectJsonPost(fake: FakeFetch, path: string): Record<string, unknown> {
  const [request] = operationRequests(fake);
  expect(request?.method).toBe('POST');
  expect(request?.url.href).toBe(`https://my.ence.do${path}`);
  expect(Object.keys(request?.headers ?? {}).sort()).toEqual(['authorization', 'content-type']);
  expect(request?.headers['content-type']).toBe('application/json');
  return request?.json() as Record<string, unknown>;
}

describe('crypto.hmacVerify', () => {
  // verifies: REQ-OPS-005, REQ-AUTH-005
  it('posts {kid, msg, mac} without alg, with scope keymgmt:use:<kid>, and returns true for verified: true', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/verify', TRUE);
    const result = await loggedInClient(fake).crypto.hmacVerify({ kid: KID.toUpperCase(), msg: MSG, mac: bytes(32, 7) });
    expect(result).toBe(true);
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    expect(expectJsonPost(fake, '/api/crypto/hmac/verify')).toEqual({ kid: KID, msg: 'AQID', mac: b64(bytes(32, 7)) });
  });

  // verifies: REQ-OPS-005, REQ-OPS-004
  it('returns false for a 200 with verified: false (a wrong MAC is not an HTTP error)', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/verify', FALSE);
    await expect(loggedInClient(fake).crypto.hmacVerify({ kid: KID, msg: MSG, mac: bytes(32) })).resolves.toBe(false);
  });

  // verifies: REQ-OPS-005, REQ-OPS-004
  it('raises HemNotFoundError, not false, for the stored-key 404 (unknown key, AES or SHA1 key)', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/verify', { status: 404 });
    const error = await loggedInClient(fake).crypto.hmacVerify({ kid: KID, msg: MSG, mac: bytes(32) }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemNotFoundError);
    expect((error as HemNotFoundError).status).toBe(404);
  });

  // verifies: REQ-OPS-005, REQ-API-005
  it.each([
    [{ kid: KID, msg: MSG, mac: bytes(MAX_MAC_BYTES + 1) }, 'mac'],
    [{ kid: KID, msg: MSG, mac: bytes(0) }, 'mac'],
    [{ kid: KID, msg: MSG, mac: 'AQ==' }, 'mac'],
    [{ kid: KID, msg: bytes(0), mac: bytes(32) }, 'msg'],
    [{ kid: KID, msg: bytes(2049), mac: bytes(32) }, 'msg'],
    [{ kid: 'k', msg: MSG, mac: bytes(32) }, 'kid'],
  ])('refuses %j naming %s without any request', async (params, parameter) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).crypto.hmacVerify(params as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-OPS-005
  it('accepts a 64-byte MAC', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/verify', TRUE);
    await loggedInClient(fake).crypto.hmacVerify({ kid: KID, msg: MSG, mac: bytes(64) });
    expect(operationRequests(fake)).toHaveLength(1);
  });
});

describe('crypto.sign', () => {
  // verifies: REQ-OPS-006, REQ-AUTH-005
  it('posts {kid, msg, alg} with scope keymgmt:use:<kid> and returns the signature bytes', async () => {
    const signature = bytes(64, 5);
    const fake = loginDevice().on('POST', '/api/crypto/exdsa/sign', { body: { sign: b64(signature) } });
    const result = await loggedInClient(fake).crypto.sign({ kid: KID.toUpperCase(), msg: MSG, alg: 'Ed25519' });
    expect(result).toEqual(signature);
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    expect(expectJsonPost(fake, '/api/crypto/exdsa/sign')).toEqual({ kid: KID, msg: 'AQID', alg: 'Ed25519' });
  });

  // verifies: REQ-OPS-006
  it.each(['Ed25519ph', 'Ed25519ctx', 'Ed448', 'Ed448ph'] as const)('adds ctx (base64) with %s', async (alg) => {
    const fake = loginDevice().on('POST', '/api/crypto/exdsa/sign', { body: { sign: 'AQ==' } });
    await loggedInClient(fake).crypto.sign({ kid: KID, msg: MSG, alg, ctx: Uint8Array.from([9, 8]) });
    expect(operationRequests(fake)[0]?.json()).toEqual({ kid: KID, msg: 'AQID', alg, ctx: 'CQg=' });
  });

  // verifies: REQ-OPS-006
  it.each(SIGNATURE_ALGORITHMS)('accepts algorithm %s', async (alg) => {
    const fake = loginDevice().on('POST', '/api/crypto/exdsa/sign', { body: { sign: 'AQ==' } });
    await loggedInClient(fake).crypto.sign({ kid: KID, msg: MSG, alg });
    expect((operationRequests(fake)[0]?.json() as { alg: string }).alg).toBe(alg);
  });

  // verifies: REQ-OPS-006, REQ-API-005
  it.each([
    [{ kid: KID, msg: MSG, alg: 'SHA1WithECDSA' }, 'alg'],
    [{ kid: KID, msg: MSG, alg: 'ed25519' }, 'alg'],
    [{ kid: KID, msg: MSG }, 'alg'],
    [{ kid: KID, msg: MSG, alg: 'Ed25519ph', ctx: bytes(MAX_CONTEXT_BYTES + 1) }, 'ctx'],
    [{ kid: KID, msg: MSG, alg: 'Ed25519ph', ctx: 'text' }, 'ctx'],
    [{ kid: KID, msg: MSG, alg: 'Ed25519', ctx: bytes(1) }, 'ctx'],
    [{ kid: KID, msg: MSG, alg: 'SHA256WithECDSA', ctx: bytes(1) }, 'ctx'],
    [{ kid: KID, msg: bytes(0), alg: 'Ed25519' }, 'msg'],
    [{ kid: KID, msg: bytes(2049), alg: 'Ed25519' }, 'msg'],
    [{ kid: 'k', msg: MSG, alg: 'Ed25519' }, 'kid'],
  ])('refuses %j naming %s without any request', async (params, parameter) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).crypto.sign(params as unknown as SignParams).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-OPS-006
  it('accepts a 255-byte context and a 2048-byte message', async () => {
    const fake = loginDevice().always('POST', '/api/crypto/exdsa/sign', { body: { sign: 'AQ==' } });
    await loggedInClient(fake).crypto.sign({ kid: KID, msg: bytes(2048), alg: 'Ed448', ctx: bytes(MAX_CONTEXT_BYTES) });
    expect(operationRequests(fake)).toHaveLength(1);
  });

  // verifies: REQ-OPS-006
  it('raises HemOperationFailedError for 406 (key not a signing key, algorithm mismatch)', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/exdsa/sign', { status: 406 });
    await expect(loggedInClient(fake).crypto.sign({ kid: KID, msg: MSG, alg: 'SHA256WithECDSA' })).rejects.toThrow(HemOperationFailedError);
  });
});

describe('crypto.verify', () => {
  // verifies: REQ-OPS-007, REQ-AUTH-005
  it('posts {kid, msg, sign, alg} with scope keymgmt:use:<kid> and returns true for verified: true', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/exdsa/verify', TRUE);
    const result = await loggedInClient(fake).crypto.verify({ kid: KID.toUpperCase(), msg: MSG, sign: bytes(64, 5), alg: 'Ed25519' });
    expect(result).toBe(true);
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    expect(expectJsonPost(fake, '/api/crypto/exdsa/verify')).toEqual({ kid: KID, msg: 'AQID', alg: 'Ed25519', sign: b64(bytes(64, 5)) });
  });

  // verifies: REQ-OPS-007
  it('adds ctx with a context variant', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/exdsa/verify', TRUE);
    await loggedInClient(fake).crypto.verify({ kid: KID, msg: MSG, sign: bytes(114), alg: 'Ed448ph', ctx: Uint8Array.from([1]) });
    expect(operationRequests(fake)[0]?.json()).toEqual({ kid: KID, msg: 'AQID', alg: 'Ed448ph', ctx: 'AQ==', sign: b64(bytes(114)) });
  });

  // verifies: REQ-OPS-007, REQ-OPS-004
  it('returns false for a 200 with verified: false (an invalid signature is not an HTTP error)', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/exdsa/verify', FALSE);
    await expect(loggedInClient(fake).crypto.verify({ kid: KID, msg: MSG, sign: bytes(64), alg: 'Ed25519' })).resolves.toBe(false);
  });

  // verifies: REQ-OPS-007, REQ-API-005
  it.each([
    [{ kid: KID, msg: MSG, sign: bytes(0), alg: 'Ed25519' }, 'sign'],
    [{ kid: KID, msg: MSG, sign: 'AQ==', alg: 'Ed25519' }, 'sign'],
    [{ kid: KID, msg: MSG, alg: 'Ed25519' }, 'sign'],
    [{ kid: KID, msg: MSG, sign: bytes(64), alg: 'RSA' }, 'alg'],
    [{ kid: KID, msg: MSG, sign: bytes(64), alg: 'Ed25519', ctx: bytes(1) }, 'ctx'],
  ])('refuses %j naming %s without any request', async (params, parameter) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).crypto.verify(params as unknown as VerifyParams).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });
});

describe('verify result, fail closed (every verify operation)', () => {
  const calls = {
    hmacVerify: (fake: FakeFetch) => loggedInClient(fake).crypto.hmacVerify({ kid: KID, msg: MSG, mac: bytes(32) }),
    verify: (fake: FakeFetch) => loggedInClient(fake).crypto.verify({ kid: KID, msg: MSG, sign: bytes(64), alg: 'Ed25519' }),
    mldsaVerify: (fake: FakeFetch) => loggedInClient(fake).crypto.mldsaVerify({ kid: KID, msg: MSG, sign: bytes(2420) }),
  };
  const paths = { hmacVerify: '/api/crypto/hmac/verify', verify: '/api/crypto/exdsa/verify', mldsaVerify: '/api/crypto/pqc/mldsa/verify' } as const;
  const names = Object.keys(calls) as (keyof typeof calls)[];

  // verifies: REQ-OPS-004, REQ-OPS-005, REQ-OPS-007, REQ-OPS-014
  it.each(names)('%s: 200 verified: true gives true, verified: false gives false', async (name) => {
    await expect(calls[name](loginDevice().on('POST', paths[name], TRUE))).resolves.toBe(true);
    await expect(calls[name](loginDevice().on('POST', paths[name], FALSE))).resolves.toBe(false);
    // Unknown fields beside the verdict are ignored.
    await expect(calls[name](loginDevice().on('POST', paths[name], { body: { verified: true, extra: 1 } }))).resolves.toBe(true);
  });

  const malformed: [string, { status?: number; body?: unknown }][] = [
    ['verified missing', { body: {} }],
    ['verified missing, another field true', { body: { valid: true, ok: true } }],
    ['verified null', { body: { verified: null } }],
    ['verified "true"', { body: { verified: 'true' } }],
    ['verified "false"', { body: { verified: 'false' } }],
    ['verified 1', { body: { verified: 1 } }],
    ['verified 0', { body: { verified: 0 } }],
    ['verified [true]', { body: { verified: [true] } }],
    ['verified {}', { body: { verified: {} } }],
    ['an empty body', { status: 200 }],
    ['a whitespace body', { body: '  \n' }],
    ['a non-JSON body', { body: 'verified' }],
    ['a truncated JSON body', { body: '{"verified":true' }],
    ['a JSON array', { body: [{ verified: true }] }],
    ['a JSON true', { body: 'true' }],
    ['a JSON string', { body: '"verified"' }],
    ['verified only in a nested object', { body: { result: { verified: true } } }],
    ['verified twice, false then true', { body: '{"verified":false,"verified":true}' }],
    ['verified twice, true then false', { body: '{"verified":true,"verified":false}' }],
    ['verified twice, once escaped', { body: '{"verified":false,"verifi\\u0065d":true}' }],
    ['a non-UTF-8 body', { body: Uint8Array.from([0x7b, 0xff, 0x7d]) }],
  ];

  // verifies: REQ-OPS-004, REQ-OPS-005, REQ-OPS-007, REQ-OPS-014
  it.each(names.flatMap((name) => malformed.map(([label, reply]) => [name, label, reply] as const)))('%s: a 200 with %s raises HemProtocolError', async (name, _label, reply) => {
    const error = await calls[name](loginDevice().on('POST', paths[name], reply)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as HemProtocolError).status).toBe(200);
    expect((error as HemProtocolError).operation).toBe(`crypto.${name}`);
  });

  // verifies: REQ-OPS-004
  it.each(names.flatMap((name) => [201, 202, 203, 204, 206].map((status) => [name, status] as const)))('%s: a %i with verified: true raises (only 200 carries a verdict)', async (name, status) => {
    const reply = status === 204 ? { status } : { status, body: { verified: true } };
    await expect(calls[name](loginDevice().on('POST', paths[name], reply))).rejects.toThrow(HemProtocolError);
  });

  // The 0.2.1 ML-DSA cases (795, 100, 406, 400, 409, 412, 418, 500, 999) are among these: each now raises.
  const statuses: [number, abstract new (...args: never[]) => HemError][] = [
    [100, HemDeviceError],
    [302, HemDeviceError],
    [400, HemBadRequestError],
    [401, HemUnauthenticatedError],
    [403, HemForbiddenError],
    [404, HemNotFoundError],
    [406, HemOperationFailedError],
    [409, HemDeviceStateError],
    [412, HemOriginRejectedError],
    [413, HemPayloadTooLargeError],
    [418, HemTlsRequiredError],
    [500, HemDeviceError],
    [503, HemDeviceStateError],
    [795, HemDeviceError],
    [999, HemDeviceError],
  ];

  // verifies: REQ-OPS-004, REQ-OPS-005, REQ-OPS-007, REQ-OPS-014
  it.each(names.flatMap((name) => statuses.map(([status, ErrorClass]) => [name, status, ErrorClass] as const)))(
    '%s: status %i raises its error class, never a boolean',
    async (name, status, ErrorClass) => {
      // 401 on the operation: the client re-authenticates once (REQ-AUTH-008); the fake keeps answering 401.
      // A body claiming success must not turn the status into a verdict.
      const reply = status === 302 ? { status, headers: { location: '/elsewhere' } } : { status, body: { verified: true } };
      const error = await calls[name](loginDevice().always('POST', paths[name], reply)).catch((e: unknown) => e);
      expect(typeof error).not.toBe('boolean');
      expect(error).toBeInstanceOf(ErrorClass);
      expect((error as HemError).status).toBe(status);
    },
  );

  // verifies: REQ-OPS-014, REQ-OPS-004
  it('mldsaVerify: the 409 of a busy ML-DSA lock (OAS 502) is HemDeviceStateError, not false', async () => {
    const error = await calls.mldsaVerify(loginDevice().on('POST', paths.mldsaVerify, { status: 409 })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemDeviceStateError);
    expect((error as HemDeviceStateError).code).toBe('DEVICE_STATE');
  });

  // verifies: REQ-OPS-004
  it('the verdict reader refuses a spec that does not require verified or accepts an empty reply', () => {
    const reply = { status: 200, headers: new Headers(), body: new TextEncoder().encode('{"verified":true,"step":7}'), text: () => '{"verified":true,"step":7}' };
    expect(readVerified(CRYPTO_VERIFY, reply)).toEqual({ verified: true, response: { verified: true, step: 7 } });
    expect(() => readVerified({ ...CRYPTO_VERIFY, required: [] }, reply)).toThrow(TypeError);
    expect(() => readVerified({ ...CRYPTO_VERIFY, emptyResponse: true }, reply)).toThrow(TypeError);
  });

  // verifies: REQ-OPS-004
  it.each(names)('%s: a transport failure raises instead of answering', async (name) => {
    const fake = loginDevice().on('POST', paths[name], new TypeError('fetch failed'));
    await expect(calls[name](fake)).rejects.toThrow(HemUnreachableError);
  });
});

describe('hmacVerify, sign and verify over plain HTTP', () => {
  // verifies: REQ-NET-003
  it('are refused before any request', async () => {
    const fake = loginDevice();
    const client = loggedInClient(fake, { url: 'http://192.168.7.1' });
    await expect(client.crypto.hmacVerify({ kid: KID, msg: MSG, mac: bytes(32) })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.crypto.sign({ kid: KID, msg: MSG, alg: 'Ed25519' })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.crypto.verify({ kid: KID, msg: MSG, sign: bytes(64), alg: 'Ed25519' })).rejects.toThrow(HemTlsRequiredError);
    expect(fake.requests).toHaveLength(0);
  });
});
