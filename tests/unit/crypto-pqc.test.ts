// ML-KEM encapsulation and decapsulation, ML-DSA sign and verify (M2), revised for
// firmware 1.3.1 (M4): the reply checks, the ML-DSA modes and context rules, and
// X-Wing encapsulation and decapsulation on one token for a two-value scope set.
// The fail-closed verify result shared with HMAC and ExDSA verify is tested in
// crypto-sign-verify.test.ts.
import { describe, expect, it } from 'vitest';
import {
  HemBadRequestError,
  type HemClient,
  HemDeviceError,
  HemDeviceStateError,
  HemForbiddenError,
  HemNotFoundError,
  HemOperationFailedError,
  HemOriginRejectedError,
  HemProtocolError,
  HemTlsRequiredError,
  HemUnauthenticatedError,
  HemUnreachableError,
  HemValidationError,
  MAX_CONTEXT_BYTES,
  MLDSA_MODES,
  MLDSA_SIGNATURE_BYTES,
  MLKEM_CIPHERTEXT_BYTES,
  MLKEM_SHARED_SECRET_BYTES,
  type MldsaSignParams,
  type MldsaVerifyParams,
  type MlkemDecapsParams,
  XWING_CIPHERTEXT_BYTES,
  XWING_PUBLIC_KEY_BYTES,
  type XwingDecapsParams,
} from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';
import { claimsOf } from '../support/login.js';

const KID = '00112233445566778899aabbccddeeff';
const EXT_KID = 'fedcba9876543210fedcba9876543210';
const bytes = (length: number, fill = 0x41): Uint8Array => new Uint8Array(length).fill(fill);
const b64 = (data: Uint8Array): string => btoa(String.fromCharCode(...data));
const MSG = Uint8Array.from([1, 2, 3]);
const SS = bytes(32, 7);
const CT = bytes(1088, 8);
const XCT = bytes(XWING_CIPHERTEXT_BYTES, 9);
const SIG65 = bytes(3309, 5);

function expectJsonPost(fake: FakeFetch, path: string): Record<string, unknown> {
  const [request] = operationRequests(fake);
  expect(request?.method).toBe('POST');
  expect(request?.url.href).toBe(`https://my.ence.do${path}`);
  expect(Object.keys(request?.headers ?? {}).sort()).toEqual(['authorization', 'content-type']);
  return request?.json() as Record<string, unknown>;
}

/** Everything an error exposes, as text: message, JSON form, properties, stack, body, cause. */
function exposed(error: unknown): string[] {
  const e = error as HemProtocolError;
  return [e.message, JSON.stringify(e), JSON.stringify(Object.entries(e)), String(e.stack), JSON.stringify(e.body ?? null), String(e.bodyText ?? ''), String(e.cause ?? '')];
}

/** The error is a HemProtocolError that carries none of `secrets`, and no body or cause. */
function expectSecretFree(error: unknown, secrets: readonly string[]): void {
  expect(error).toBeInstanceOf(HemProtocolError);
  for (const text of exposed(error)) for (const secret of secrets) expect(text).not.toContain(secret);
  const e = error as HemProtocolError;
  expect(e.body).toBeUndefined();
  expect(e.bodyText).toBeUndefined();
  expect(e.cause).toBeUndefined();
}

async function expectRefused(run: (client: HemClient) => Promise<unknown>, parameter: string): Promise<HemValidationError> {
  const fake = loginDevice();
  const error = await run(loggedInClient(fake)).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(HemValidationError);
  expect((error as HemValidationError).parameter).toBe(parameter);
  expect(fake.requests).toHaveLength(0);
  return error as HemValidationError;
}

describe('crypto.mlkemEncaps', () => {
  // verifies: REQ-OPS-011, REQ-AUTH-005
  it('posts {kid} with scope keymgmt:use:<kid> and returns the parameter set, secret and ciphertext', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/pqc/mlkem/encaps', { body: { alg: 'MLKEM768', ss: b64(SS), ct: b64(CT) } });
    const result = await loggedInClient(fake).crypto.mlkemEncaps({ kid: KID.toUpperCase() });
    expect(result).toEqual({ alg: 'MLKEM768', sharedSecret: SS, ciphertext: CT });
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    expect(expectJsonPost(fake, '/api/crypto/pqc/mlkem/encaps')).toEqual({ kid: KID });
  });

  // verifies: REQ-OPS-011
  it.each(Object.entries(MLKEM_CIPHERTEXT_BYTES))('accepts %s with a %i-byte ciphertext', async (alg, size) => {
    const fake = loginDevice().on('POST', '/api/crypto/pqc/mlkem/encaps', { body: { alg, ss: b64(SS), ct: b64(bytes(size)) } });
    const result = await loggedInClient(fake).crypto.mlkemEncaps({ kid: KID });
    expect(result.alg).toBe(alg);
    expect(result.ciphertext).toHaveLength(size);
  });

  // verifies: REQ-OPS-011, REQ-API-009
  it.each([
    ['an unknown parameter set', { alg: 'MLKEM2048', ss: b64(SS), ct: b64(CT) }, 'alg'],
    ['a scope string in alg (1.2.2 quirk 2)', { alg: `keymgmt:use:${KID}`, ss: b64(SS), ct: b64(CT) }, 'alg'],
    ['a 31-byte secret', { alg: 'MLKEM768', ss: b64(bytes(31, 7)), ct: b64(CT) }, 'ss'],
    ['a 33-byte secret', { alg: 'MLKEM768', ss: b64(bytes(33, 7)), ct: b64(CT) }, 'ss'],
    ['a secret that is not base64', { alg: 'MLKEM768', ss: `${b64(SS)}*`, ct: b64(CT) }, 'ss'],
    ['an MLKEM768 ciphertext named MLKEM512', { alg: 'MLKEM512', ss: b64(SS), ct: b64(CT) }, 'ct'],
    ['a 1087-byte MLKEM768 ciphertext', { alg: 'MLKEM768', ss: b64(SS), ct: b64(bytes(1087)) }, 'ct'],
  ])('raises HemProtocolError for %s, without the secret', async (_name, body, field) => {
    const fake = loginDevice().on('POST', '/api/crypto/pqc/mlkem/encaps', { body });
    const error = await loggedInClient(fake).crypto.mlkemEncaps({ kid: KID }).catch((e: unknown) => e);
    expectSecretFree(error, [b64(SS), b64(SS).slice(0, 40), body.ss]);
    expect((error as Error).message).toContain(`"${field}"`);
  });

  // verifies: REQ-OPS-011
  it.each([
    [400, HemBadRequestError],
    [404, HemNotFoundError],
    [406, HemOperationFailedError],
    [409, HemDeviceStateError],
  ])('raises for status %i its class (1.3.1: 400 not an ML-KEM key, 404 unknown, 406 encapsulation failed)', async (status, ErrorClass) => {
    const fake = loginDevice().on('POST', '/api/crypto/pqc/mlkem/encaps', { status });
    await expect(loggedInClient(fake).crypto.mlkemEncaps({ kid: KID })).rejects.toThrow(ErrorClass);
  });

  // verifies: REQ-API-005
  it('refuses a bad key id without any request', async () => {
    await expectRefused((c) => c.crypto.mlkemEncaps({ kid: 'nope' }), 'kid');
  });
});

describe('crypto.mlkemDecaps', () => {
  // verifies: REQ-OPS-012, REQ-AUTH-005
  it('posts {kid, ct} with scope keymgmt:use:<kid> and returns { alg, sharedSecret }', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/pqc/mlkem/decaps', { body: { alg: 'MLKEM768', ss: b64(SS) } });
    const result = await loggedInClient(fake).crypto.mlkemDecaps({ kid: KID, ct: CT });
    expect(result).toEqual({ alg: 'MLKEM768', sharedSecret: SS });
    expect(result.sharedSecret).toHaveLength(MLKEM_SHARED_SECRET_BYTES);
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    expect(expectJsonPost(fake, '/api/crypto/pqc/mlkem/decaps')).toEqual({ kid: KID, ct: b64(CT) });
  });

  // verifies: REQ-OPS-012
  it.each(Object.entries(MLKEM_CIPHERTEXT_BYTES))('accepts %s for a %i-byte ciphertext', async (alg, length) => {
    const fake = loginDevice().on('POST', '/api/crypto/pqc/mlkem/decaps', { body: { alg, ss: b64(SS) } });
    expect((await loggedInClient(fake).crypto.mlkemDecaps({ kid: KID, ct: bytes(length) })).alg).toBe(alg);
    expect(operationRequests(fake)).toHaveLength(1);
  });

  // verifies: REQ-OPS-012, REQ-API-009
  it.each([
    ['no alg', { ss: b64(SS) }],
    ['the 1.2.2 scope string in alg (quirk 2)', { alg: `keymgmt:use:${KID}`, ss: b64(SS) }],
    ['a parameter set that is not the ciphertext size sent', { alg: 'MLKEM1024', ss: b64(SS) }],
    ['a 31-byte secret', { alg: 'MLKEM768', ss: b64(bytes(31, 7)) }],
    ['a secret that is not a string', { alg: 'MLKEM768', ss: 7 }],
  ])('raises HemProtocolError for %s, without the secret', async (_name, body) => {
    const fake = loginDevice().on('POST', '/api/crypto/pqc/mlkem/decaps', { body });
    const error = await loggedInClient(fake).crypto.mlkemDecaps({ kid: KID, ct: CT }).catch((e: unknown) => e);
    expectSecretFree(error, [b64(SS), b64(bytes(31, 7))]);
  });

  // verifies: REQ-OPS-012, REQ-API-005
  it.each([
    [{ kid: KID, ct: bytes(767) }, 'ct'],
    [{ kid: KID, ct: bytes(1089) }, 'ct'],
    [{ kid: KID, ct: bytes(1120) }, 'ct'],
    [{ kid: KID, ct: bytes(0) }, 'ct'],
    [{ kid: KID, ct: 'text' }, 'ct'],
    [{ kid: KID }, 'ct'],
    [{ kid: 'k', ct: CT }, 'kid'],
  ])('refuses %j naming %s without any request', async (params, parameter) => {
    await expectRefused((c) => c.crypto.mlkemDecaps(params as unknown as MlkemDecapsParams), parameter);
  });

  // verifies: REQ-OPS-012
  it.each([
    [400, HemBadRequestError],
    [404, HemNotFoundError],
    [406, HemOperationFailedError],
    [409, HemDeviceStateError],
  ])('raises for status %i its class (1.3.1: 400 wrong key or a length not the key\'s)', async (status, ErrorClass) => {
    const fake = loginDevice().on('POST', '/api/crypto/pqc/mlkem/decaps', { status });
    await expect(loggedInClient(fake).crypto.mlkemDecaps({ kid: KID, ct: CT })).rejects.toThrow(ErrorClass);
  });
});

/** A fake device answering both X-Wing routes. */
function xwingDevice(fake = loginDevice()): FakeFetch {
  return fake
    .always('POST', '/api/crypto/pqc/xwing/encaps', { body: { alg: 'X-Wing', ss: b64(SS), ct: b64(XCT) } })
    .always('POST', '/api/crypto/pqc/xwing/decaps', { body: { alg: 'X-Wing', ss: b64(SS) } });
}

describe('crypto.xwingEncaps and crypto.xwingDecaps', () => {
  // verifies: REQ-OPS-021, REQ-AUTH-005
  it('encaps posts {kid, ext_kid} with one token for the set {keymgmt:use:<kid>, keymgmt:use:<ext_kid>}, kid first', async () => {
    const fake = xwingDevice();
    const result = await loggedInClient(fake).crypto.xwingEncaps({ kid: KID.toUpperCase(), extKid: EXT_KID.toUpperCase() });
    expect(result).toEqual({ alg: 'X-Wing', sharedSecret: SS, ciphertext: XCT });
    expect(loginScopes(fake)).toEqual([[`keymgmt:use:${KID}`, `keymgmt:use:${EXT_KID}`]]);
    expect(expectJsonPost(fake, '/api/crypto/pqc/xwing/encaps')).toEqual({ kid: KID, ext_kid: EXT_KID });
    const [request] = operationRequests(fake);
    expect(claimsOf((request?.headers['authorization'] as string).replace('Bearer ', ''))['scope']).toEqual([`keymgmt:use:${KID}`, `keymgmt:use:${EXT_KID}`]);
  });

  // verifies: REQ-OPS-022, REQ-AUTH-005
  it('decaps posts {kid, ext_kid, ct} on the same two-value token and returns { alg, sharedSecret }', async () => {
    const fake = xwingDevice();
    const client = loggedInClient(fake);
    const { ciphertext } = await client.crypto.xwingEncaps({ kid: KID, extKid: EXT_KID });
    expect(await client.crypto.xwingDecaps({ kid: KID, extKid: EXT_KID, ct: ciphertext })).toEqual({ alg: 'X-Wing', sharedSecret: SS });
    // The pair's token also serves a call that needs one of its values.
    await client.crypto.mlkemDecaps({ kid: KID, ct: CT }).catch(() => undefined);
    expect(loginScopes(fake)).toEqual([[`keymgmt:use:${KID}`, `keymgmt:use:${EXT_KID}`]]);
    const requests = operationRequests(fake);
    expect(requests[1]?.json()).toEqual({ kid: KID, ext_kid: EXT_KID, ct: b64(XCT) });
    expect(new Set(requests.map((r) => r.headers['authorization'])).size).toBe(1);
  });

  // verifies: REQ-AUTH-005, REQ-OPS-021
  it('a cached token for one of the two values does not serve the pair: one login for the set', async () => {
    const fake = xwingDevice().always('POST', '/api/crypto/pqc/mlkem/encaps', { body: { alg: 'MLKEM768', ss: b64(SS), ct: b64(CT) } });
    const client = loggedInClient(fake);
    await client.crypto.mlkemEncaps({ kid: KID });
    await client.crypto.xwingEncaps({ kid: KID, extKid: EXT_KID });
    await client.crypto.xwingEncaps({ kid: KID, extKid: EXT_KID });
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`, [`keymgmt:use:${KID}`, `keymgmt:use:${EXT_KID}`]]);
  });

  // verifies: REQ-OPS-021, REQ-OPS-022, REQ-API-005
  it.each([
    [{ kid: KID, extKid: KID }, 'extKid'],
    [{ kid: KID, extKid: KID.toUpperCase() }, 'extKid'],
    [{ kid: 'k', extKid: EXT_KID }, 'kid'],
    [{ kid: KID, extKid: `${EXT_KID}0` }, 'extKid'],
    [{ kid: KID, extKid: `g${EXT_KID.slice(1)}` }, 'extKid'],
    [{ kid: KID }, 'extKid'],
  ])('encaps refuses %j naming %s without any request', async (params, parameter) => {
    await expectRefused((c) => c.crypto.xwingEncaps(params as never), parameter);
  });

  // verifies: REQ-OPS-022, REQ-API-005
  it.each([
    [{ kid: KID, extKid: EXT_KID, ct: bytes(1119) }, 'ct'],
    [{ kid: KID, extKid: EXT_KID, ct: bytes(1121) }, 'ct'],
    [{ kid: KID, extKid: EXT_KID, ct: bytes(1088) }, 'ct'],
    [{ kid: KID, extKid: EXT_KID, ct: bytes(0) }, 'ct'],
    [{ kid: KID, extKid: EXT_KID, ct: 'text' }, 'ct'],
    [{ kid: KID, extKid: EXT_KID }, 'ct'],
    [{ kid: KID, extKid: KID.toUpperCase(), ct: XCT }, 'extKid'],
    [{ kid: 'k', extKid: EXT_KID, ct: XCT }, 'kid'],
  ])('decaps refuses %j naming %s without any request', async (params, parameter) => {
    await expectRefused((c) => c.crypto.xwingDecaps(params as unknown as XwingDecapsParams), parameter);
  });

  // verifies: REQ-OPS-021, REQ-API-009
  it.each([
    ['an ML-KEM name in alg', { alg: 'MLKEM768', ss: b64(SS), ct: b64(XCT) }],
    ['no alg', { ss: b64(SS), ct: b64(XCT) }],
    ['a 31-byte secret', { alg: 'X-Wing', ss: b64(bytes(31, 7)), ct: b64(XCT) }],
    ['a 33-byte secret', { alg: 'X-Wing', ss: b64(bytes(33, 7)), ct: b64(XCT) }],
    ['a 1119-byte ciphertext', { alg: 'X-Wing', ss: b64(SS), ct: b64(bytes(1119)) }],
    ['a 1121-byte ciphertext', { alg: 'X-Wing', ss: b64(SS), ct: b64(bytes(1121)) }],
    ['no ciphertext', { alg: 'X-Wing', ss: b64(SS) }],
  ])('encaps raises HemProtocolError for %s, without the secret', async (_name, body) => {
    const fake = loginDevice().on('POST', '/api/crypto/pqc/xwing/encaps', { body });
    const error = await loggedInClient(fake).crypto.xwingEncaps({ kid: KID, extKid: EXT_KID }).catch((e: unknown) => e);
    expectSecretFree(error, [b64(SS), b64(bytes(31, 7)), b64(bytes(33, 7))]);
  });

  // verifies: REQ-OPS-022, REQ-API-009
  it.each([
    ['an ML-KEM name in alg', { alg: 'MLKEM768', ss: b64(SS) }],
    ['no alg', { ss: b64(SS) }],
    ['a 31-byte secret', { alg: 'X-Wing', ss: b64(bytes(31, 7)) }],
    ['no secret', { alg: 'X-Wing' }],
  ])('decaps raises HemProtocolError for %s, without the secret', async (_name, body) => {
    const fake = loginDevice().on('POST', '/api/crypto/pqc/xwing/decaps', { body });
    const error = await loggedInClient(fake).crypto.xwingDecaps({ kid: KID, extKid: EXT_KID, ct: XCT }).catch((e: unknown) => e);
    expectSecretFree(error, [b64(SS), b64(bytes(31, 7))]);
  });

  // verifies: REQ-OPS-021, REQ-OPS-022
  it.each([
    [400, HemBadRequestError],
    [403, HemForbiddenError],
    [404, HemNotFoundError],
    [406, HemOperationFailedError],
    [409, HemDeviceStateError],
  ])('both raise for status %i its class', async (status, ErrorClass) => {
    const fake = loginDevice().always('POST', /^\/api\/crypto\/pqc\/xwing\//, { status });
    const client = loggedInClient(fake);
    await expect(client.crypto.xwingEncaps({ kid: KID, extKid: EXT_KID })).rejects.toThrow(ErrorClass);
    await expect(client.crypto.xwingDecaps({ kid: KID, extKid: EXT_KID, ct: XCT })).rejects.toThrow(ErrorClass);
  });

  // verifies: REQ-OPS-021
  it('exports the X-Wing sizes: a 1120-byte ciphertext and a 1216-byte public key (1184 + 32)', () => {
    expect(XWING_CIPHERTEXT_BYTES).toBe(1088 + 32);
    expect(XWING_PUBLIC_KEY_BYTES).toBe(1184 + 32);
  });
});

describe('secret replies of ML-KEM and X-Wing', () => {
  const SECRET = new TextEncoder().encode('EHEMTEST post-quantum secret!!!!');
  const SECRET_B64 = b64(SECRET);
  const runs = [
    { name: 'mlkemEncaps', path: '/api/crypto/pqc/mlkem/encaps', run: (c: HemClient) => c.crypto.mlkemEncaps({ kid: KID }) },
    { name: 'mlkemDecaps', path: '/api/crypto/pqc/mlkem/decaps', run: (c: HemClient) => c.crypto.mlkemDecaps({ kid: KID, ct: CT }) },
    { name: 'xwingEncaps', path: '/api/crypto/pqc/xwing/encaps', run: (c: HemClient) => c.crypto.xwingEncaps({ kid: KID, extKid: EXT_KID }) },
    { name: 'xwingDecaps', path: '/api/crypto/pqc/xwing/decaps', run: (c: HemClient) => c.crypto.xwingDecaps({ kid: KID, extKid: EXT_KID, ct: XCT }) },
  ];

  // verifies: REQ-API-009
  it.each(runs)('$name: a 200 reply without a required field carries none of the secret into the error', async ({ path, run }) => {
    // The secret is present, `alg` (required by every one) is missing.
    const fake = loginDevice().on('POST', path, { body: { ss: SECRET_B64, ct: b64(CT), other: SECRET_B64 } });
    expectSecretFree(await run(loggedInClient(fake)).catch((e: unknown) => e), [SECRET_B64]);
  });

  // verifies: REQ-API-009
  it.each(runs.filter((r) => r.name.endsWith('Encaps')))('$name: a 200 reply without the ciphertext carries none of the secret into the error', async ({ path, run }) => {
    const fake = loginDevice().on('POST', path, { body: { alg: path.includes('xwing') ? 'X-Wing' : 'MLKEM768', ss: SECRET_B64 } });
    expectSecretFree(await run(loggedInClient(fake)).catch((e: unknown) => e), [SECRET_B64]);
  });

  // verifies: REQ-API-009
  it.each(runs)('$name: a non-JSON 200 reply carries none of the secret into the error', async ({ path, run }) => {
    const fake = loginDevice().on('POST', path, { status: 200, body: `{"alg":"MLKEM768","ss":"${SECRET_B64}"` });
    expectSecretFree(await run(loggedInClient(fake)).catch((e: unknown) => e), [SECRET_B64]);
  });

  // verifies: REQ-API-009
  it.each(runs)('$name: a secret that is not base64 carries none of it into the error', async ({ path, run }) => {
    const alg = path.includes('xwing') ? 'X-Wing' : 'MLKEM768';
    const fake = loginDevice().on('POST', path, { body: { alg, ss: `${SECRET_B64}*`, ct: b64(path.includes('xwing') ? XCT : CT) } });
    expectSecretFree(await run(loggedInClient(fake)).catch((e: unknown) => e), [SECRET_B64]);
  });
});

describe('crypto.mldsaSign', () => {
  const signDevice = (alg = 'MLDSA65', signature = SIG65): FakeFetch => loginDevice().always('POST', '/api/crypto/pqc/mldsa/sign', { body: { alg, sign: b64(signature) } });

  // verifies: REQ-OPS-013, REQ-AUTH-005
  it('posts {kid, msg} with scope keymgmt:use:<kid> and returns the parameter set and signature', async () => {
    const fake = signDevice();
    const result = await loggedInClient(fake).crypto.mldsaSign({ kid: KID.toUpperCase(), msg: MSG });
    expect(result).toEqual({ alg: 'MLDSA65', signature: SIG65 });
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    // No mode given: the 0.2.1 pure body, without `mode`.
    expect(expectJsonPost(fake, '/api/crypto/pqc/mldsa/sign')).toEqual({ kid: KID, msg: 'AQID' });
  });

  // verifies: REQ-OPS-013
  it('adds ctx (base64) when given, 1 to 255 bytes', async () => {
    const fake = signDevice();
    const client = loggedInClient(fake);
    await client.crypto.mldsaSign({ kid: KID, msg: MSG, ctx: Uint8Array.from([9]) });
    await client.crypto.mldsaSign({ kid: KID, msg: MSG, ctx: bytes(MAX_CONTEXT_BYTES) });
    const [short, max] = operationRequests(fake);
    expect(short?.json()).toEqual({ kid: KID, msg: 'AQID', ctx: 'CQ==' });
    expect((max?.json() as { ctx: string }).ctx).toBe(b64(bytes(MAX_CONTEXT_BYTES)));
  });

  // verifies: REQ-OPS-013
  it('lists the five modes of the reference', () => {
    expect(MLDSA_MODES).toEqual(['ML-DSA', 'HashML-DSA-SHA256', 'HashML-DSA-SHA384', 'HashML-DSA-SHA512', 'ML-DSA-mu']);
    expect(Object.isFrozen(MLDSA_MODES)).toBe(true);
  });

  // verifies: REQ-OPS-013
  it.each([
    [{ mode: 'ML-DSA', msg: MSG }, { kid: KID, msg: 'AQID', mode: 'ML-DSA' }],
    [{ mode: 'ML-DSA', msg: bytes(2048), ctx: bytes(1) }, { kid: KID, msg: b64(bytes(2048)), ctx: 'QQ==', mode: 'ML-DSA' }],
    [{ mode: 'HashML-DSA-SHA256', msg: bytes(32) }, { kid: KID, msg: b64(bytes(32)), mode: 'HashML-DSA-SHA256' }],
    [{ mode: 'HashML-DSA-SHA384', msg: bytes(48), ctx: bytes(2) }, { kid: KID, msg: b64(bytes(48)), ctx: 'QUE=', mode: 'HashML-DSA-SHA384' }],
    [{ mode: 'HashML-DSA-SHA512', msg: bytes(64) }, { kid: KID, msg: b64(bytes(64)), mode: 'HashML-DSA-SHA512' }],
    [{ mode: 'ML-DSA-mu', msg: bytes(64) }, { kid: KID, msg: b64(bytes(64)), mode: 'ML-DSA-mu' }],
  ])('sends mode when given: %j', async (params, body) => {
    const fake = signDevice();
    await loggedInClient(fake).crypto.mldsaSign({ kid: KID, ...params } as MldsaSignParams);
    expect(expectJsonPost(fake, '/api/crypto/pqc/mldsa/sign')).toEqual(body);
  });

  // verifies: REQ-OPS-013, REQ-API-005, REQ-API-019
  it.each([
    [{ ctx: bytes(MAX_CONTEXT_BYTES + 1) }, 'ctx'],
    [{ ctx: bytes(0) }, 'ctx'],
    [{ ctx: 'text' }, 'ctx'],
    [{ msg: bytes(0) }, 'msg'],
    [{ msg: bytes(2049) }, 'msg'],
    [{ kid: 'k' }, 'kid'],
    [{ mode: 'ML-DSA-X' }, 'mode'],
    [{ mode: 'ml-dsa' }, 'mode'],
    [{ mode: '' }, 'mode'],
    [{ mode: 7 }, 'mode'],
    [{ mode: 'HashML-DSA-SHA256', msg: bytes(31) }, 'msg'],
    [{ mode: 'HashML-DSA-SHA256', msg: bytes(33) }, 'msg'],
    [{ mode: 'HashML-DSA-SHA384', msg: bytes(47) }, 'msg'],
    [{ mode: 'HashML-DSA-SHA384', msg: bytes(32) }, 'msg'],
    [{ mode: 'HashML-DSA-SHA512', msg: bytes(63) }, 'msg'],
    [{ mode: 'ML-DSA-mu', msg: bytes(63) }, 'msg'],
    [{ mode: 'ML-DSA-mu', msg: bytes(65) }, 'msg'],
    [{ mode: 'ML-DSA-mu', msg: bytes(64), ctx: bytes(1) }, 'ctx'],
  ])('refuses %j naming %s without any request', async (extra, parameter) => {
    await expectRefused((c) => c.crypto.mldsaSign({ kid: KID, msg: MSG, ...extra } as never), parameter);
  });

  // verifies: REQ-OPS-013
  it.each([
    ['an unknown parameter set', 'MLDSA99', SIG65],
    ['a signature of another set\'s size', 'MLDSA44', SIG65],
    ['a signature one byte short', 'MLDSA65', bytes(3308)],
  ])('raises HemProtocolError for %s', async (_name, alg, signature) => {
    await expect(loggedInClient(signDevice(alg, signature)).crypto.mldsaSign({ kid: KID, msg: MSG })).rejects.toThrow(HemProtocolError);
  });

  // verifies: REQ-OPS-013
  it.each(Object.entries(MLDSA_SIGNATURE_BYTES))('accepts %s with a %i-byte signature', async (alg, size) => {
    expect((await loggedInClient(signDevice(alg, bytes(size))).crypto.mldsaSign({ kid: KID, msg: MSG })).signature).toHaveLength(size);
  });

  // verifies: REQ-OPS-013
  it.each([
    [400, HemBadRequestError],
    [404, HemNotFoundError],
    [406, HemOperationFailedError],
    [409, HemDeviceStateError],
  ])('raises for status %i its class (409 also the ML-DSA lock, 404 also the seed-load lock)', async (status, ErrorClass) => {
    const fake = loginDevice().on('POST', '/api/crypto/pqc/mldsa/sign', { status });
    await expect(loggedInClient(fake).crypto.mldsaSign({ kid: KID, msg: MSG })).rejects.toThrow(ErrorClass);
  });
});

describe('crypto.mldsaVerify', () => {
  const SIGN = bytes(2420, 5);
  const verify = (fake: FakeFetch, extra: Partial<MldsaVerifyParams> = {}): Promise<boolean> =>
    loggedInClient(fake).crypto.mldsaVerify({ kid: KID, msg: MSG, sign: SIGN, ...extra });

  // verifies: REQ-OPS-014, REQ-AUTH-005
  it('posts {kid, msg, sign} plus ctx with scope keymgmt:use:<kid> and returns true for verified: true', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/pqc/mldsa/verify', { body: { verified: true } });
    expect(await verify(fake, { ctx: Uint8Array.from([1]) })).toBe(true);
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    expect(expectJsonPost(fake, '/api/crypto/pqc/mldsa/verify')).toEqual({ kid: KID, msg: 'AQID', ctx: 'AQ==', sign: b64(SIGN) });
  });

  // verifies: REQ-OPS-014
  it('sends mode when given, with the mode rules of signing', async () => {
    const fake = loginDevice().always('POST', '/api/crypto/pqc/mldsa/verify', { body: { verified: true } });
    expect(await verify(fake, { mode: 'HashML-DSA-SHA512', msg: bytes(64), ctx: bytes(3) })).toBe(true);
    expect(await verify(fake, { mode: 'ML-DSA-mu', msg: bytes(64) })).toBe(true);
    const [hash, mu] = operationRequests(fake);
    expect(hash?.json()).toEqual({ kid: KID, msg: b64(bytes(64)), ctx: 'QUFB', mode: 'HashML-DSA-SHA512', sign: b64(SIGN) });
    expect(mu?.json()).toEqual({ kid: KID, msg: b64(bytes(64)), mode: 'ML-DSA-mu', sign: b64(SIGN) });
  });

  // verifies: REQ-OPS-014, REQ-OPS-004
  it('returns false for a 200 with verified: false (bad signature, wrong size, internal failure)', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/pqc/mldsa/verify', { body: { verified: false } });
    expect(await verify(fake)).toBe(false);
  });

  // verifies: REQ-OPS-014, REQ-OPS-004
  it.each([
    [795, HemDeviceError],
    [100, HemDeviceError],
    [406, HemOperationFailedError],
    [400, HemBadRequestError],
    [404, HemNotFoundError],
    [409, HemDeviceStateError],
    [412, HemOriginRejectedError],
    [418, HemTlsRequiredError],
    [500, HemDeviceError],
    [999, HemDeviceError],
    [401, HemUnauthenticatedError],
    [403, HemForbiddenError],
  ])('raises for status %i: the 0.2.1 rule "any completed status is false" is withdrawn', async (status, ErrorClass) => {
    const fake = loginDevice().always('POST', '/api/crypto/pqc/mldsa/verify', { status });
    await expect(verify(fake)).rejects.toThrow(ErrorClass);
  });

  // verifies: REQ-OPS-014
  it('raises for a transport failure and for a redirect instead of answering false', async () => {
    const unreachable = loginDevice().on('POST', '/api/crypto/pqc/mldsa/verify', new TypeError('fetch failed'));
    await expect(verify(unreachable)).rejects.toThrow(HemUnreachableError);
    const redirect = loginDevice().on('POST', '/api/crypto/pqc/mldsa/verify', { status: 302, headers: { location: '/elsewhere' } });
    await expect(verify(redirect)).rejects.toThrow(HemDeviceError);
  });

  // verifies: REQ-OPS-014, REQ-API-005
  it('refuses a request whose JSON body would exceed 7300 bytes, naming the HashML-DSA and ML-DSA-mu modes, with zero fetch calls', async () => {
    const error = await expectRefused((c) => c.crypto.mldsaVerify({ kid: KID, msg: bytes(2048), sign: bytes(MLDSA_SIGNATURE_BYTES.MLDSA87) }), 'body');
    expect(error.message).toContain('7300');
    expect(error.message).toContain('HashML-DSA-*');
    expect(error.message).toContain('ML-DSA-mu');
  });

  // verifies: REQ-OPS-014
  it('sends an ML-DSA-87 signature with a 798-byte message (the body limit leaves room for about 800)', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/pqc/mldsa/verify', { body: { verified: true } });
    expect(await verify(fake, { msg: bytes(798), sign: bytes(MLDSA_SIGNATURE_BYTES.MLDSA87) })).toBe(true);
  });

  // verifies: REQ-OPS-014, REQ-API-005, REQ-API-019
  it.each([
    [{ sign: bytes(0) }, 'sign'],
    [{ sign: bytes(MLDSA_SIGNATURE_BYTES.MLDSA87 + 1) }, 'sign'],
    [{ sign: 'text' }, 'sign'],
    [{ ctx: bytes(MAX_CONTEXT_BYTES + 1) }, 'ctx'],
    [{ ctx: bytes(0) }, 'ctx'],
    [{ msg: bytes(0) }, 'msg'],
    [{ kid: 'k' }, 'kid'],
    [{ mode: 'ML-DSA-X' }, 'mode'],
    [{ mode: 'HashML-DSA-SHA256', msg: bytes(48) }, 'msg'],
    [{ mode: 'ML-DSA-mu', msg: bytes(32) }, 'msg'],
    [{ mode: 'ML-DSA-mu', msg: bytes(64), ctx: bytes(1) }, 'ctx'],
  ])('refuses %j naming %s without any request', async (extra, parameter) => {
    await expectRefused((c) => c.crypto.mldsaVerify({ kid: KID, msg: MSG, sign: SIGN, ...extra } as never), parameter);
  });
});

describe('post-quantum operations over plain HTTP', () => {
  // verifies: REQ-NET-003
  it('are refused before any request', async () => {
    const fake = loginDevice();
    const client = loggedInClient(fake, { url: 'http://192.168.7.1' });
    await expect(client.crypto.mlkemEncaps({ kid: KID })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.crypto.mlkemDecaps({ kid: KID, ct: CT })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.crypto.xwingEncaps({ kid: KID, extKid: EXT_KID })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.crypto.xwingDecaps({ kid: KID, extKid: EXT_KID, ct: XCT })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.crypto.mldsaSign({ kid: KID, msg: MSG })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.crypto.mldsaVerify({ kid: KID, msg: MSG, sign: bytes(1) })).rejects.toThrow(HemTlsRequiredError);
    expect(fake.requests).toHaveLength(0);
  });
});
