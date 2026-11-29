// Encrypt and decrypt in CBC, GCM and ChaCha20-Poly1305 mode (M2; firmware 1.3.1
// rules, M4: no ECB, 12-byte GCM IV, AAD up to 256 bytes, ciphertext up to 2064).
import { describe, expect, it } from 'vitest';
import {
  CIPHER_ALGORITHMS,
  type DecryptParams,
  type EncryptParams,
  HemBadRequestError,
  HemNotFoundError,
  HemOperationFailedError,
  HemProtocolError,
  HemTlsRequiredError,
  HemValidationError,
  MAX_AAD_BYTES,
} from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

const KID = '00112233445566778899aabbccddeeff';
const bytes = (length: number, fill = 0x41): Uint8Array => new Uint8Array(length).fill(fill);
const b64 = (data: Uint8Array): string => btoa(String.fromCharCode(...data));
const IV16 = bytes(16, 1);
const IV12 = bytes(12, 1);
const TAG = bytes(16, 2);
const CT = bytes(32, 3);
const PT = bytes(20, 4);
const enc = (text: string): Uint8Array => new TextEncoder().encode(text);

function expectJsonPost(fake: FakeFetch, path: string): Record<string, unknown> {
  const [request] = operationRequests(fake);
  expect(request?.method).toBe('POST');
  expect(request?.url.href).toBe(`https://my.ence.do${path}`);
  expect(Object.keys(request?.headers ?? {}).sort()).toEqual(['authorization', 'content-type']);
  return request?.json() as Record<string, unknown>;
}

describe('CIPHER_ALGORITHMS', () => {
  // verifies: REQ-OPS-008
  it('is exactly the seven algorithms of firmware 1.3.1, without ECB (OAS 11694-11709)', () => {
    expect(CIPHER_ALGORITHMS).toEqual(['AES128-CBC', 'AES192-CBC', 'AES256-CBC', 'AES128-GCM', 'AES192-GCM', 'AES256-GCM', 'CHACHA20-POLY1305']);
    expect(Object.isFrozen(CIPHER_ALGORITHMS)).toBe(true);
    expect(MAX_AAD_BYTES).toBe(256);
  });
});

describe('crypto.encrypt', () => {
  // verifies: REQ-OPS-008, REQ-AUTH-005
  it('posts {kid, msg, alg} with scope keymgmt:use:<kid> and returns ciphertext, the 12-byte IV and the tag for GCM', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/cipher/encrypt', { body: { ciphertext: b64(CT), iv: b64(IV12), tag: b64(TAG) } });
    const result = await loggedInClient(fake).crypto.encrypt({ kid: KID.toUpperCase(), msg: PT, alg: 'AES256-GCM' });
    expect(result).toEqual({ ciphertext: CT, iv: IV12, tag: TAG });
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    expect(expectJsonPost(fake, '/api/crypto/cipher/encrypt')).toEqual({ kid: KID, msg: b64(PT), alg: 'AES256-GCM' });
  });

  // verifies: REQ-OPS-008
  it('returns ciphertext and the 16-byte IV for CBC (a stray tag is not returned), and nonce and tag for ChaCha20-Poly1305', async () => {
    const fake = loginDevice().on(
      'POST',
      '/api/crypto/cipher/encrypt',
      { body: { ciphertext: b64(CT), iv: b64(IV16) } },
      { body: { ciphertext: b64(CT), iv: b64(IV16), tag: b64(TAG) } },
      { body: { ciphertext: b64(CT), iv: b64(IV12), tag: b64(TAG) } },
    );
    const client = loggedInClient(fake);
    expect(await client.crypto.encrypt({ kid: KID, msg: PT, alg: 'AES128-CBC' })).toEqual({ ciphertext: CT, iv: IV16 });
    expect(await client.crypto.encrypt({ kid: KID, msg: PT, alg: 'AES192-CBC' })).toEqual({ ciphertext: CT, iv: IV16 });
    expect(await client.crypto.encrypt({ kid: KID, msg: PT, alg: 'CHACHA20-POLY1305' })).toEqual({ ciphertext: CT, iv: IV12, tag: TAG });
  });

  // verifies: REQ-OPS-008
  it.each(['AES128-GCM', 'CHACHA20-POLY1305'] as const)('adds aad (base64) for %s, up to 256 bytes', async (alg) => {
    const fake = loginDevice().always('POST', '/api/crypto/cipher/encrypt', { body: { ciphertext: b64(CT), iv: b64(IV12), tag: b64(TAG) } });
    const client = loggedInClient(fake);
    await client.crypto.encrypt({ kid: KID, msg: PT, alg, aad: Uint8Array.from([7, 7]) });
    await client.crypto.encrypt({ kid: KID, msg: PT, alg, aad: bytes(MAX_AAD_BYTES) });
    const [short, max] = operationRequests(fake);
    expect(short?.json()).toEqual({ kid: KID, msg: b64(PT), alg, aad: 'Bwc=' });
    expect((max?.json() as { aad: string }).aad).toBe(b64(bytes(MAX_AAD_BYTES)));
  });

  // verifies: REQ-OPS-008
  it.each(CIPHER_ALGORITHMS)('accepts algorithm %s and sends it unchanged', async (alg) => {
    const iv = alg.endsWith('CBC') ? IV16 : IV12;
    const fake = loginDevice().on('POST', '/api/crypto/cipher/encrypt', { body: { ciphertext: b64(CT), iv: b64(iv), tag: b64(TAG) } });
    await loggedInClient(fake).crypto.encrypt({ kid: KID, msg: bytes(16), alg });
    expect((operationRequests(fake)[0]?.json() as { alg: string }).alg).toBe(alg);
  });

  // verifies: REQ-OPS-008, REQ-API-005, REQ-API-019
  it.each([
    [{ kid: KID, msg: PT, alg: 'AES256-ECB' }, 'alg'],
    [{ kid: KID, msg: bytes(32), alg: 'AES128-ECB' }, 'alg'],
    [{ kid: KID, msg: bytes(32), alg: 'AES192-ECB' }, 'alg'],
    [{ kid: KID, msg: PT, alg: 'AES256-CTR' }, 'alg'],
    [{ kid: KID, msg: PT, alg: 'aes256-gcm' }, 'alg'],
    [{ kid: KID, msg: PT, alg: 'ChaCha20-Poly1305' }, 'alg'],
    [{ kid: KID, msg: PT }, 'alg'],
    [{ kid: KID, msg: bytes(0), alg: 'AES256-CBC' }, 'msg'],
    [{ kid: KID, msg: bytes(2049), alg: 'AES256-CBC' }, 'msg'],
    [{ kid: KID, msg: PT, alg: 'AES256-CBC', aad: bytes(1) }, 'aad'],
    [{ kid: KID, msg: PT, alg: 'AES256-GCM', aad: bytes(0) }, 'aad'],
    [{ kid: KID, msg: PT, alg: 'CHACHA20-POLY1305', aad: bytes(MAX_AAD_BYTES + 1) }, 'aad'],
    [{ kid: KID, msg: PT, alg: 'AES256-GCM', aad: 'text' }, 'aad'],
    [{ kid: 'k', msg: PT, alg: 'AES256-GCM' }, 'kid'],
  ])('refuses %j naming %s without any request', async (params, parameter) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).crypto.encrypt(params as unknown as EncryptParams).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-OPS-008
  it.each([
    ['AES256-CBC', { ciphertext: b64(CT) }, 'iv'],
    ['AES256-CBC', { ciphertext: b64(CT), iv: b64(IV12) }, 'iv'],
    ['AES256-GCM', { ciphertext: b64(CT), iv: b64(IV16), tag: b64(TAG) }, 'iv'],
    ['AES256-GCM', { ciphertext: b64(CT), iv: b64(IV12) }, 'tag'],
    ['AES256-GCM', { ciphertext: b64(CT), iv: b64(IV12), tag: b64(bytes(12)) }, 'tag'],
    ['CHACHA20-POLY1305', { ciphertext: b64(CT), iv: b64(IV16), tag: b64(TAG) }, 'iv'],
    ['CHACHA20-POLY1305', { ciphertext: b64(CT), iv: b64(IV12) }, 'tag'],
    ['CHACHA20-POLY1305', { ciphertext: b64(CT), iv: b64(IV12), tag: b64(bytes(17)) }, 'tag'],
  ] as const)('raises HemProtocolError for a %s reply %j (field %s missing or of the wrong length)', async (alg, reply, field) => {
    const fake = loginDevice().on('POST', '/api/crypto/cipher/encrypt', { body: reply });
    const error = await loggedInClient(fake).crypto.encrypt({ kid: KID, msg: PT, alg }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toContain(`"${field}"`);
  });

  // verifies: REQ-OPS-008
  it.each([
    [400, HemBadRequestError],
    [404, HemNotFoundError],
    [406, HemOperationFailedError],
  ] as const)('raises the class of a %d', async (status, ErrorClass) => {
    const fake = loginDevice().on('POST', '/api/crypto/cipher/encrypt', { status });
    await expect(loggedInClient(fake).crypto.encrypt({ kid: KID, msg: PT, alg: 'AES256-GCM' })).rejects.toThrow(ErrorClass);
  });
});

describe('crypto.decrypt', () => {
  // verifies: REQ-OPS-009, REQ-AUTH-005
  it('posts {kid, msg, alg, iv, tag, aad} for GCM with scope keymgmt:use:<kid> and returns the plaintext bytes', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/cipher/decrypt', { body: { plaintext: b64(PT) } });
    const result = await loggedInClient(fake).crypto.decrypt({ kid: KID.toUpperCase(), msg: CT, alg: 'AES256-GCM', iv: IV12, tag: TAG, aad: Uint8Array.from([7, 7]) });
    expect(result).toEqual(PT);
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    expect(expectJsonPost(fake, '/api/crypto/cipher/decrypt')).toEqual({ kid: KID, msg: b64(CT), alg: 'AES256-GCM', iv: b64(IV12), tag: b64(TAG), aad: 'Bwc=' });
  });

  // verifies: REQ-OPS-009
  it('posts {kid, msg, alg, iv} for CBC, a 16-byte GCM IV of firmware before 1.3.x, and nonce, tag and aad for ChaCha20-Poly1305', async () => {
    const fake = loginDevice().always('POST', '/api/crypto/cipher/decrypt', { body: { plaintext: b64(PT) } });
    const client = loggedInClient(fake);
    await client.crypto.decrypt({ kid: KID, msg: CT, alg: 'AES128-CBC', iv: IV16 });
    await client.crypto.decrypt({ kid: KID, msg: CT, alg: 'AES192-GCM', iv: IV16, tag: TAG });
    await client.crypto.decrypt({ kid: KID, msg: bytes(5), alg: 'CHACHA20-POLY1305', iv: IV12, tag: TAG, aad: bytes(MAX_AAD_BYTES) });
    const [cbc, oldGcm, chacha] = operationRequests(fake);
    expect(cbc?.json()).toEqual({ kid: KID, msg: b64(CT), alg: 'AES128-CBC', iv: b64(IV16) });
    expect(oldGcm?.json()).toEqual({ kid: KID, msg: b64(CT), alg: 'AES192-GCM', iv: b64(IV16), tag: b64(TAG) });
    expect(chacha?.json()).toEqual({ kid: KID, msg: b64(bytes(5)), alg: 'CHACHA20-POLY1305', iv: b64(IV12), tag: b64(TAG), aad: b64(bytes(MAX_AAD_BYTES)) });
  });

  // verifies: REQ-OPS-009, REQ-API-005
  it('accepts a 2064-byte ciphertext and refuses 2065 bytes before sending', async () => {
    const fake = loginDevice().always('POST', '/api/crypto/cipher/decrypt', { body: { plaintext: b64(PT) } });
    const client = loggedInClient(fake);
    await client.crypto.decrypt({ kid: KID, msg: bytes(2064), alg: 'AES256-CBC', iv: IV16 });
    await client.crypto.decrypt({ kid: KID, msg: bytes(2064), alg: 'AES256-GCM', iv: IV12, tag: TAG });
    const error = await client.crypto.decrypt({ kid: KID, msg: bytes(2065), alg: 'AES256-GCM', iv: IV12, tag: TAG }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('msg');
    expect(operationRequests(fake)).toHaveLength(2);
  });

  // verifies: REQ-OPS-009, REQ-API-005, REQ-API-019
  it.each([
    [{ kid: KID, msg: CT, alg: 'AES256-CBC' }, 'iv'],
    [{ kid: KID, msg: CT, alg: 'AES256-GCM', tag: TAG }, 'iv'],
    [{ kid: KID, msg: CT, alg: 'CHACHA20-POLY1305', tag: TAG }, 'iv'],
    [{ kid: KID, msg: CT, alg: 'AES256-CBC', iv: bytes(15) }, 'iv'],
    [{ kid: KID, msg: CT, alg: 'AES256-CBC', iv: bytes(17) }, 'iv'],
    [{ kid: KID, msg: CT, alg: 'AES256-CBC', iv: IV12 }, 'iv'],
    [{ kid: KID, msg: CT, alg: 'AES256-GCM', iv: bytes(11), tag: TAG }, 'iv'],
    [{ kid: KID, msg: CT, alg: 'AES256-GCM', iv: bytes(13), tag: TAG }, 'iv'],
    [{ kid: KID, msg: CT, alg: 'AES256-GCM', iv: bytes(17), tag: TAG }, 'iv'],
    [{ kid: KID, msg: CT, alg: 'CHACHA20-POLY1305', iv: IV16, tag: TAG }, 'iv'],
    [{ kid: KID, msg: CT, alg: 'AES256-GCM', iv: 'AAAAAAAAAAAAAAAA', tag: TAG }, 'iv'],
    [{ kid: KID, msg: CT, alg: 'AES256-GCM', iv: IV12 }, 'tag'],
    [{ kid: KID, msg: CT, alg: 'CHACHA20-POLY1305', iv: IV12 }, 'tag'],
    [{ kid: KID, msg: CT, alg: 'AES256-GCM', iv: IV12, tag: bytes(12) }, 'tag'],
    [{ kid: KID, msg: CT, alg: 'CHACHA20-POLY1305', iv: IV12, tag: bytes(17) }, 'tag'],
    [{ kid: KID, msg: CT, alg: 'AES256-CBC', iv: IV16, tag: TAG }, 'tag'],
    [{ kid: KID, msg: CT, alg: 'AES256-GCM', iv: IV12, tag: bytes(0) }, 'tag'],
    [{ kid: KID, msg: CT, alg: 'AES256-CBC', iv: IV16, tag: bytes(0) }, 'tag'],
    [{ kid: KID, msg: CT, alg: 'AES256-CBC', iv: IV16, aad: bytes(1) }, 'aad'],
    [{ kid: KID, msg: CT, alg: 'AES256-GCM', iv: IV12, tag: TAG, aad: bytes(0) }, 'aad'],
    [{ kid: KID, msg: CT, alg: 'CHACHA20-POLY1305', iv: IV12, tag: TAG, aad: bytes(MAX_AAD_BYTES + 1) }, 'aad'],
    [{ kid: KID, msg: bytes(20), alg: 'AES256-CBC', iv: IV16 }, 'msg'],
    [{ kid: KID, msg: bytes(0), alg: 'AES256-GCM', iv: IV12, tag: TAG }, 'msg'],
    [{ kid: KID, msg: bytes(2065), alg: 'CHACHA20-POLY1305', iv: IV12, tag: TAG }, 'msg'],
    [{ kid: KID, msg: CT, alg: 'AES256-ECB' }, 'alg'],
    [{ kid: KID, msg: CT, alg: 'AES256-XTS', iv: IV16 }, 'alg'],
    [{ kid: 'k', msg: CT, alg: 'AES256-GCM', iv: IV12, tag: TAG }, 'kid'],
  ])('refuses %j naming %s without any request', async (params, parameter) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).crypto.decrypt(params as unknown as DecryptParams).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-OPS-009
  it.each([
    [400, HemBadRequestError],
    [404, HemNotFoundError],
    [406, HemOperationFailedError],
  ] as const)('raises the class of a %d (406: decryption or authentication failure)', async (status, ErrorClass) => {
    const fake = loginDevice().on('POST', '/api/crypto/cipher/decrypt', { status });
    await expect(loggedInClient(fake).crypto.decrypt({ kid: KID, msg: CT, alg: 'AES256-GCM', iv: IV12, tag: TAG })).rejects.toThrow(ErrorClass);
  });
});

describe('secret replies of decrypt and unwrap', () => {
  const SECRET = enc('EHEMTEST plaintext secret');
  const SECRET_B64 = b64(SECRET);
  const secretFree = (error: unknown): void => {
    expect(error).toBeInstanceOf(HemProtocolError);
    const e = error as HemProtocolError;
    const texts = [e.message, JSON.stringify(e), JSON.stringify(Object.entries(e)), String(e.stack), JSON.stringify(e.body ?? null), String(e.bodyText ?? ''), String(e.cause ?? '')];
    for (const text of texts) {
      expect(text).not.toContain(SECRET_B64);
      expect(text).not.toContain('EHEMTEST plaintext secret');
    }
    expect(e.body).toBeUndefined();
    expect(e.bodyText).toBeUndefined();
    expect(e.cause).toBeUndefined();
  };
  const runs = [
    { name: 'decrypt', path: '/api/crypto/cipher/decrypt', run: (fake: FakeFetch) => loggedInClient(fake).crypto.decrypt({ kid: KID, msg: CT, alg: 'AES256-GCM', iv: IV12, tag: TAG }) },
    { name: 'unwrap', path: '/api/crypto/cipher/unwrap', run: (fake: FakeFetch) => loggedInClient(fake).crypto.unwrap({ kid: KID, msg: bytes(40) }) },
  ];

  // verifies: REQ-API-009
  it.each(runs)('$name: a 200 reply without the required field carries none of the secret into the error', async ({ path, run }) => {
    const fake = loginDevice().on('POST', path, { body: { secret: SECRET_B64 } });
    secretFree(await run(fake).catch((e: unknown) => e));
  });

  // verifies: REQ-API-009
  it.each(runs)('$name: a non-JSON 200 reply carries none of the secret into the error', async ({ path, run }) => {
    const fake = loginDevice().on('POST', path, { status: 200, body: `{"plaintext":"${SECRET_B64}", "unwrapped":"${SECRET_B64}"` });
    secretFree(await run(fake).catch((e: unknown) => e));
  });
});

describe('encrypt and decrypt over plain HTTP', () => {
  // verifies: REQ-NET-003
  it('are refused before any request', async () => {
    const fake = loginDevice();
    const client = loggedInClient(fake, { url: 'http://192.168.7.1' });
    await expect(client.crypto.encrypt({ kid: KID, msg: PT, alg: 'AES256-GCM' })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.crypto.decrypt({ kid: KID, msg: CT, alg: 'AES256-CBC', iv: IV16 })).rejects.toThrow(HemTlsRequiredError);
    expect(fake.requests).toHaveLength(0);
  });
});
