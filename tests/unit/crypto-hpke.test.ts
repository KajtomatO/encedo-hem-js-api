// HPKE seal and open of firmware 1.3.1 (M4): the three recipient forms and their
// token postures (one key, the X-Wing pair on one two-value token, any valid
// token for a public key), the local refusals, the reply checks, the statuses
// and the plaintext kept out of errors.
import { describe, expect, it } from 'vitest';
import {
  HPKE_AEAD_IDS,
  HPKE_AEADS,
  HPKE_KDF_IDS,
  HPKE_KDFS,
  HPKE_KEM_PARAMETERS,
  HPKE_KEMS,
  HPKE_TAG_BYTES,
  HemBadRequestError,
  type HemClient,
  HemDeviceStateError,
  HemForbiddenError,
  HemNotFoundError,
  HemOperationFailedError,
  HemProtocolError,
  HemTlsRequiredError,
  HemValidationError,
  type HpkeKem,
  type HpkeOpenParams,
  type HpkeSealParams,
  MAX_HPKE_AAD_BYTES,
  MAX_HPKE_CIPHERTEXT_BYTES,
  MAX_HPKE_ENC_BYTES,
  MAX_HPKE_INFO_BYTES,
  MAX_HPKE_MESSAGE_BYTES,
} from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import type { FakeFetch } from '../support/fake-fetch.js';
import { claimsOf } from '../support/login.js';

const KID = '00112233445566778899aabbccddeeff';
const EXT_KID = 'fedcba9876543210fedcba9876543210';
const SEAL = '/api/crypto/hpke/seal';
const OPEN = '/api/crypto/hpke/open';
const bytes = (length: number, fill = 0x41): Uint8Array => new Uint8Array(length).fill(fill);
const b64 = (data: Uint8Array): string => btoa(String.fromCharCode(...data));
const MSG = Uint8Array.from([1, 2, 3]);
const hex4 = (n: number): string => n.toString(16).padStart(4, '0');

/** The suite fields the device reports for a KEM with its default or the given KDF and AEAD. */
function suiteOf(kem: HpkeKem, kdf: string = HPKE_KEM_PARAMETERS[kem].defaultKdf, aead: string = HPKE_KEM_PARAMETERS[kem].defaultAead) {
  return { mode: 'base', suite: `${hex4(HPKE_KEM_PARAMETERS[kem].id)}-${hex4(HPKE_KDF_IDS[kdf as keyof typeof HPKE_KDF_IDS])}-${hex4(HPKE_AEAD_IDS[aead as keyof typeof HPKE_AEAD_IDS])}`, kem, kdf, aead };
}

/** A seal reply for `kem`: enc of its Nenc, ct of the message + 16. */
function sealReply(kem: HpkeKem, msgLength = MSG.length, extra: Record<string, unknown> = {}) {
  return { body: { ...suiteOf(kem), enc: b64(bytes(HPKE_KEM_PARAMETERS[kem].encBytes, 5)), ct: b64(bytes(msgLength + 16, 6)), ...extra } };
}

const PLAINTEXT = new TextEncoder().encode('EHEMTEST HPKE plaintext!');
const PLAINTEXT_B64 = b64(PLAINTEXT);
const CT = bytes(PLAINTEXT.length + 16, 9);
const ENC = bytes(32, 8);

function openReply(kem: HpkeKem = 'DHKEM-X25519', extra: Record<string, unknown> = {}) {
  return { body: { ...suiteOf(kem), plaintext: PLAINTEXT_B64, ...extra } };
}

function body(fake: FakeFetch): Record<string, unknown> {
  const [request] = operationRequests(fake);
  expect(request?.method).toBe('POST');
  expect(Object.keys(request?.headers ?? {}).sort()).toEqual(['authorization', 'content-type']);
  return request?.json() as Record<string, unknown>;
}

function bearerScope(fake: FakeFetch, index = 0): unknown {
  const request = operationRequests(fake)[index];
  return claimsOf((request?.headers['authorization'] as string).replace('Bearer ', ''))['scope'];
}

/** Everything an error exposes, as text. */
function exposed(error: unknown): string[] {
  const e = error as HemProtocolError;
  return [e.message, JSON.stringify(e), JSON.stringify(Object.entries(e)), String(e.stack), JSON.stringify(e.body ?? null), String(e.bodyText ?? ''), String(e.cause ?? '')];
}

function expectPlaintextFree(error: unknown): void {
  expect(error).toBeInstanceOf(HemProtocolError);
  for (const text of exposed(error)) {
    expect(text).not.toContain(PLAINTEXT_B64);
    expect(text).not.toContain(PLAINTEXT_B64.slice(0, 16));
    expect(text).not.toContain('EHEMTEST HPKE');
  }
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

describe('HPKE suite tables', () => {
  // verifies: REQ-OPS-023
  it('lists the KEMs, KDFs and AEADs of the reference with the IANA ids, sizes and defaults', () => {
    expect([...HPKE_KEMS]).toEqual(['DHKEM-P256', 'DHKEM-P384', 'DHKEM-P521', 'DHKEM-X25519', 'DHKEM-X448', 'MLKEM512', 'MLKEM768', 'MLKEM1024', 'X-Wing']);
    expect([...HPKE_KDFS]).toEqual(['HKDF-SHA256', 'HKDF-SHA384', 'HKDF-SHA512']);
    expect([...HPKE_AEADS]).toEqual(['AES128-GCM', 'AES256-GCM', 'CHACHA20-POLY1305']);
    // OAS 7347-7360: KEM, id, Nenc, Npk (compressed), default KDF / AEAD.
    const rows = HPKE_KEMS.map((kem) => {
      const p = HPKE_KEM_PARAMETERS[kem];
      return [kem, hex4(p.id), p.encBytes, p.publicKeyBytes, p.compressedPublicKeyBytes, p.defaultKdf, p.defaultAead];
    });
    expect(rows).toEqual([
      ['DHKEM-P256', '0010', 65, 65, 33, 'HKDF-SHA256', 'AES128-GCM'],
      ['DHKEM-P384', '0011', 97, 97, 49, 'HKDF-SHA384', 'AES256-GCM'],
      ['DHKEM-P521', '0012', 133, 133, 67, 'HKDF-SHA512', 'AES256-GCM'],
      ['DHKEM-X25519', '0020', 32, 32, undefined, 'HKDF-SHA256', 'AES128-GCM'],
      ['DHKEM-X448', '0021', 56, 56, undefined, 'HKDF-SHA512', 'AES256-GCM'],
      ['MLKEM512', '0040', 768, 800, undefined, 'HKDF-SHA256', 'AES128-GCM'],
      ['MLKEM768', '0041', 1088, 1184, undefined, 'HKDF-SHA256', 'AES256-GCM'],
      ['MLKEM1024', '0042', 1568, 1568, undefined, 'HKDF-SHA512', 'AES256-GCM'],
      ['X-Wing', '647a', 1120, 1216, undefined, 'HKDF-SHA256', 'AES256-GCM'],
    ]);
    expect(HPKE_KDF_IDS).toEqual({ 'HKDF-SHA256': 1, 'HKDF-SHA384': 2, 'HKDF-SHA512': 3 });
    expect(HPKE_AEAD_IDS).toEqual({ 'AES128-GCM': 1, 'AES256-GCM': 2, 'CHACHA20-POLY1305': 3 });
    expect([MAX_HPKE_MESSAGE_BYTES, MAX_HPKE_INFO_BYTES, MAX_HPKE_AAD_BYTES, HPKE_TAG_BYTES, MAX_HPKE_CIPHERTEXT_BYTES, MAX_HPKE_ENC_BYTES]).toEqual([2048, 128, 256, 16, 2064, 1568]);
    expect(Object.isFrozen(HPKE_KEM_PARAMETERS)).toBe(true);
    expect(Object.isFrozen(HPKE_KEM_PARAMETERS['DHKEM-P256'])).toBe(true);
  });
});

describe('crypto.hpkeSeal to a stored key', () => {
  // verifies: REQ-OPS-023, REQ-AUTH-005
  it('posts {kid, msg} with scope keymgmt:use:<kid> and returns the suite, enc and ciphertext', async () => {
    const fake = loginDevice().on('POST', SEAL, sealReply('DHKEM-X25519'));
    const result = await loggedInClient(fake).crypto.hpkeSeal({ kid: KID.toUpperCase(), msg: MSG });
    expect(result).toEqual({ suite: suiteOf('DHKEM-X25519'), enc: bytes(32, 5), ciphertext: bytes(19, 6) });
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    expect(body(fake)).toEqual({ kid: KID, msg: b64(MSG) });
    expect(operationRequests(fake)[0]?.url.href).toBe(`https://my.ence.do${SEAL}`);
  });

  // verifies: REQ-OPS-023
  it('adds kdf, aead, info and aad when given, as sent', async () => {
    const fake = loginDevice().on('POST', SEAL, { body: { ...suiteOf('DHKEM-P256', 'HKDF-SHA512', 'CHACHA20-POLY1305'), enc: b64(bytes(65)), ct: b64(bytes(19)) } });
    const info = bytes(MAX_HPKE_INFO_BYTES, 1);
    const aad = bytes(MAX_HPKE_AAD_BYTES, 2);
    const result = await loggedInClient(fake).crypto.hpkeSeal({ kid: KID, kdf: 'HKDF-SHA512', aead: 'CHACHA20-POLY1305', info, aad, msg: MSG });
    expect(result.suite).toEqual(suiteOf('DHKEM-P256', 'HKDF-SHA512', 'CHACHA20-POLY1305'));
    expect(body(fake)).toEqual({ kid: KID, kdf: 'HKDF-SHA512', aead: 'CHACHA20-POLY1305', info: b64(info), aad: b64(aad), msg: b64(MSG) });
  });

  // verifies: REQ-OPS-023
  it.each(HPKE_KEMS.filter((kem) => kem !== 'X-Wing'))('accepts a %s reply with enc of its Nenc', async (kem) => {
    const fake = loginDevice().on('POST', SEAL, sealReply(kem));
    const result = await loggedInClient(fake).crypto.hpkeSeal({ kid: KID, msg: MSG });
    expect(result.suite.kem).toBe(kem);
    expect(result.enc).toHaveLength(HPKE_KEM_PARAMETERS[kem].encBytes);
  });

  // verifies: REQ-OPS-023, REQ-AUTH-005
  it('with extKid posts {kid, ext_kid, msg} on one token for the set {keymgmt:use:<kid>, keymgmt:use:<ext_kid>}, kid first', async () => {
    const fake = loginDevice().always('POST', SEAL, sealReply('X-Wing'));
    const client = loggedInClient(fake);
    const result = await client.crypto.hpkeSeal({ kid: KID.toUpperCase(), extKid: EXT_KID.toUpperCase(), msg: MSG });
    expect(result.suite).toEqual(suiteOf('X-Wing'));
    expect(result.enc).toHaveLength(1120);
    expect(loginScopes(fake)).toEqual([[`keymgmt:use:${KID}`, `keymgmt:use:${EXT_KID}`]]);
    expect(body(fake)).toEqual({ kid: KID, ext_kid: EXT_KID, msg: b64(MSG) });
    expect(bearerScope(fake)).toEqual([`keymgmt:use:${KID}`, `keymgmt:use:${EXT_KID}`]);
    // The pair's token is cached: a second X-Wing seal needs no login.
    await client.crypto.hpkeSeal({ kid: KID, extKid: EXT_KID, msg: MSG });
    expect(loginScopes(fake)).toHaveLength(1);
  });

  // verifies: REQ-AUTH-005
  it('a cached token for kid alone does not serve the X-Wing pair: one login for the set', async () => {
    const fake = loginDevice().on('POST', SEAL, sealReply('MLKEM768')).on('POST', SEAL, sealReply('X-Wing'));
    const client = loggedInClient(fake);
    await client.crypto.hpkeSeal({ kid: KID, msg: MSG });
    await client.crypto.hpkeSeal({ kid: KID, extKid: EXT_KID, msg: MSG });
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`, [`keymgmt:use:${KID}`, `keymgmt:use:${EXT_KID}`]]);
  });
});

describe('crypto.hpkeSeal to a public key', () => {
  const PUB = bytes(32, 3);

  // verifies: REQ-OPS-023, REQ-AUTH-030
  it('posts {pubkey, kem, msg}; with an empty cache it logs in for keymgmt:list, then reuses that token', async () => {
    const fake = loginDevice().always('POST', SEAL, sealReply('DHKEM-X25519'));
    const client = loggedInClient(fake);
    const result = await client.crypto.hpkeSeal({ pubkey: PUB, kem: 'DHKEM-X25519', msg: MSG });
    expect(result.suite).toEqual(suiteOf('DHKEM-X25519'));
    expect(body(fake)).toEqual({ pubkey: b64(PUB), kem: 'DHKEM-X25519', msg: b64(MSG) });
    await client.crypto.hpkeSeal({ pubkey: PUB, kem: 'DHKEM-X25519', msg: MSG });
    expect(loginScopes(fake)).toEqual(['keymgmt:list']);
  });

  // verifies: REQ-AUTH-030
  it('sends a cached keymgmt:use:<kid> token and performs no login', async () => {
    const fake = loginDevice().on('POST', SEAL, sealReply('DHKEM-X25519')).on('POST', SEAL, sealReply('DHKEM-X25519'));
    const client = loggedInClient(fake);
    await client.crypto.hpkeSeal({ kid: KID, msg: MSG });
    await client.crypto.hpkeSeal({ pubkey: PUB, kem: 'DHKEM-X25519', msg: MSG });
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    expect(bearerScope(fake, 1)).toBe(`keymgmt:use:${KID}`);
  });

  // verifies: REQ-OPS-023
  it.each(HPKE_KEMS.flatMap((kem) => {
    const p = HPKE_KEM_PARAMETERS[kem];
    return p.compressedPublicKeyBytes === undefined ? [[kem, p.publicKeyBytes] as const] : [[kem, p.publicKeyBytes] as const, [kem, p.compressedPublicKeyBytes] as const];
  }))('sends a %s public key of %i bytes', async (kem, size) => {
    const fake = loginDevice().on('POST', SEAL, sealReply(kem));
    const result = await loggedInClient(fake).crypto.hpkeSeal({ pubkey: bytes(size, 4), kem, msg: MSG });
    expect(result.suite.kem).toBe(kem);
    expect(body(fake)['kem']).toBe(kem);
  });
});

describe('crypto.hpkeSeal refusals', () => {
  const PUB = bytes(32);

  // verifies: REQ-OPS-023, REQ-API-005, REQ-API-019
  it.each([
    ['both recipient forms', { kid: KID, pubkey: PUB, kem: 'DHKEM-X25519', msg: MSG }, 'pubkey'],
    ['no recipient', { msg: MSG }, 'kid'],
    ['extKid without kid', { extKid: EXT_KID, pubkey: PUB, kem: 'DHKEM-X25519', msg: MSG }, 'extKid'],
    ['extKid alone', { extKid: EXT_KID, msg: MSG }, 'extKid'],
    ['extKid equal to kid', { kid: KID, extKid: KID, msg: MSG }, 'extKid'],
    ['extKid equal to kid in another case', { kid: KID, extKid: KID.toUpperCase(), msg: MSG }, 'extKid'],
    ['a bad extKid', { kid: KID, extKid: `${EXT_KID}0`, msg: MSG }, 'extKid'],
    ['a bad kid', { kid: 'k', msg: MSG }, 'kid'],
    ['kem with kid', { kid: KID, kem: 'DHKEM-X25519', msg: MSG }, 'kem'],
    ['pubkey without kem', { pubkey: PUB, msg: MSG }, 'kem'],
    ['an unknown kem', { pubkey: PUB, kem: 'DHKEM-X25519 ', msg: MSG }, 'kem'],
    ['a kem in lower case', { pubkey: PUB, kem: 'x-wing', msg: MSG }, 'kem'],
    ['a 31-byte X25519 key', { pubkey: bytes(31), kem: 'DHKEM-X25519', msg: MSG }, 'pubkey'],
    ['a 33-byte X25519 key', { pubkey: bytes(33), kem: 'DHKEM-X25519', msg: MSG }, 'pubkey'],
    ['a 64-byte P-256 key', { pubkey: bytes(64), kem: 'DHKEM-P256', msg: MSG }, 'pubkey'],
    ['a 1184-byte key for X-Wing', { pubkey: bytes(1184), kem: 'X-Wing', msg: MSG }, 'pubkey'],
    ['a pubkey that is not bytes', { pubkey: b64(PUB), kem: 'DHKEM-X25519', msg: MSG }, 'pubkey'],
    ['an unknown kdf', { kid: KID, kdf: 'HKDF-SHA2-256', msg: MSG }, 'kdf'],
    ['an unknown aead', { kid: KID, aead: 'AES192-GCM', msg: MSG }, 'aead'],
    ['an empty message', { kid: KID, msg: bytes(0) }, 'msg'],
    ['a 2049-byte message', { kid: KID, msg: bytes(2049) }, 'msg'],
    ['no message', { kid: KID }, 'msg'],
    ['an empty info', { kid: KID, info: bytes(0), msg: MSG }, 'info'],
    ['a 129-byte info', { kid: KID, info: bytes(129), msg: MSG }, 'info'],
    ['an empty aad', { kid: KID, aad: bytes(0), msg: MSG }, 'aad'],
    ['a 257-byte aad', { kid: KID, aad: bytes(257), msg: MSG }, 'aad'],
  ])('refuses %s, naming the parameter, without any request', async (_name, params, parameter) => {
    const error = await expectRefused((c) => c.crypto.hpkeSeal(params as unknown as HpkeSealParams), parameter);
    if (parameter === 'info' || parameter === 'aad') expect(error.message).toMatch(/empty; omit it for none|at most/);
  });

  // verifies: REQ-API-019
  it('names "omit it for none" for an empty info or aad', async () => {
    for (const parameter of ['info', 'aad'] as const) {
      const error = await expectRefused((c) => c.crypto.hpkeSeal({ kid: KID, msg: MSG, [parameter]: new Uint8Array(0) }), parameter);
      expect(error.message).toContain('omit it for none');
    }
  });
});

describe('crypto.hpkeSeal reply checks', () => {
  // verifies: REQ-OPS-023
  it.each([
    ['mode not base', sealReply('DHKEM-X25519', 3, { mode: 'psk' }), '"mode"'],
    ['no mode', sealReply('DHKEM-X25519', 3, { mode: undefined }), '"mode"'],
    ['a suite in upper case', sealReply('X-Wing', 3, { suite: '647A-0001-0002' }), '"suite"'],
    ['a suite without dashes', sealReply('DHKEM-X25519', 3, { suite: '002000010001' }), '"suite"'],
    ['a suite of other ids', sealReply('DHKEM-X25519', 3, { suite: '0020-0001-0002' }), '"suite"'],
    ['an unknown kem', sealReply('DHKEM-X25519', 3, { kem: 'DHKEM-K256' }), '"kem"'],
    ['an unknown kdf', sealReply('DHKEM-X25519', 3, { kdf: 'HKDF-SHA1' }), '"kdf"'],
    ['an unknown aead', sealReply('DHKEM-X25519', 3, { aead: 'AES192-GCM' }), '"aead"'],
    ['X-Wing for one key', sealReply('X-Wing'), '"kem"'],
    ['enc one byte short', sealReply('DHKEM-X25519', 3, { enc: b64(bytes(31)) }), '"enc"'],
    ['enc not base64', sealReply('DHKEM-X25519', 3, { enc: '*' }), '"enc"'],
    ['ct without the tag', sealReply('DHKEM-X25519', 3, { ct: b64(bytes(3)) }), '"ct"'],
    ['ct one byte long', sealReply('DHKEM-X25519', 3, { ct: b64(bytes(20)) }), '"ct"'],
  ])('raises HemProtocolError for %s', async (_name, reply, field) => {
    const fake = loginDevice().on('POST', SEAL, reply);
    const error = await loggedInClient(fake).crypto.hpkeSeal({ kid: KID, msg: MSG }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toContain(field);
  });

  // verifies: REQ-OPS-023
  it('raises HemProtocolError when the reply names another KEM, KDF or AEAD than the request', async () => {
    const cases: [HpkeSealParams, ReturnType<typeof sealReply>][] = [
      [{ pubkey: bytes(32), kem: 'DHKEM-X25519', msg: MSG }, sealReply('DHKEM-X448')],
      [{ kid: KID, extKid: EXT_KID, msg: MSG }, sealReply('MLKEM768')],
      [{ kid: KID, kdf: 'HKDF-SHA384', msg: MSG }, sealReply('DHKEM-X25519')],
      [{ kid: KID, aead: 'CHACHA20-POLY1305', msg: MSG }, sealReply('DHKEM-X25519')],
    ];
    for (const [params, reply] of cases) {
      const fake = loginDevice().on('POST', SEAL, reply);
      await expect(loggedInClient(fake).crypto.hpkeSeal(params)).rejects.toThrow(HemProtocolError);
    }
  });

  // verifies: REQ-OPS-023
  it.each(['mode', 'suite', 'kem', 'kdf', 'aead', 'enc', 'ct'])('raises HemProtocolError for a reply without %s, carrying no body', async (field) => {
    const reply = sealReply('DHKEM-X25519');
    delete (reply.body as Record<string, unknown>)[field];
    const fake = loginDevice().on('POST', SEAL, reply);
    const error = await loggedInClient(fake).crypto.hpkeSeal({ kid: KID, msg: MSG }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as HemProtocolError).body).toBeUndefined();
  });
});

describe('crypto.hpkeSeal statuses', () => {
  // verifies: REQ-OPS-023
  it('a 403 to a stored key names a missing scope and a key pair without the HPKE flag', async () => {
    for (const params of [{ kid: KID, msg: MSG }, { kid: KID, extKid: EXT_KID, msg: MSG }]) {
      const fake = loginDevice().on('POST', SEAL, { status: 403 });
      const error = await loggedInClient(fake).crypto.hpkeSeal(params).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HemForbiddenError);
      expect((error as HemForbiddenError).status).toBe(403);
      expect((error as Error).message).toMatch(/scope keymgmt:use/);
      expect((error as Error).message).toMatch(/key pair without the HPKE mode flag/);
    }
  });

  // verifies: REQ-OPS-023
  it('a 403 to a public key names role M', async () => {
    const fake = loginDevice().on('POST', SEAL, { status: 403 });
    const error = await loggedInClient(fake).crypto.hpkeSeal({ pubkey: bytes(32), kem: 'DHKEM-X25519', msg: MSG }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemForbiddenError);
    expect((error as Error).message).toMatch(/role M/);
  });

  // verifies: REQ-OPS-023
  it.each([
    [400, HemBadRequestError],
    [404, HemNotFoundError],
    [406, HemOperationFailedError],
    [409, HemDeviceStateError],
  ])('raises for status %i its class', async (status, ErrorClass) => {
    const fake = loginDevice().always('POST', SEAL, { status });
    const client = loggedInClient(fake);
    await expect(client.crypto.hpkeSeal({ kid: KID, msg: MSG })).rejects.toThrow(ErrorClass);
    await expect(client.crypto.hpkeSeal({ pubkey: bytes(32), kem: 'DHKEM-X25519', msg: MSG })).rejects.toThrow(ErrorClass);
  });
});

describe('crypto.hpkeOpen', () => {
  // verifies: REQ-OPS-024, REQ-AUTH-005
  it('posts {kid, enc, ct} with scope keymgmt:use:<kid> and returns the suite and the plaintext', async () => {
    const fake = loginDevice().on('POST', OPEN, openReply());
    const result = await loggedInClient(fake).crypto.hpkeOpen({ kid: KID.toUpperCase(), enc: ENC, ct: CT });
    expect(result).toEqual({ suite: suiteOf('DHKEM-X25519'), plaintext: PLAINTEXT });
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    expect(body(fake)).toEqual({ kid: KID, enc: b64(ENC), ct: b64(CT) });
    expect(operationRequests(fake)[0]?.url.href).toBe(`https://my.ence.do${OPEN}`);
  });

  // verifies: REQ-OPS-024, REQ-AUTH-005
  it('with extKid and the suite inputs posts every field on one token for the two-value set', async () => {
    const fake = loginDevice().on('POST', OPEN, { body: { ...suiteOf('X-Wing', 'HKDF-SHA384', 'CHACHA20-POLY1305'), plaintext: PLAINTEXT_B64 } });
    const info = bytes(1, 1);
    const aad = bytes(1, 2);
    const enc = bytes(1120);
    const result = await loggedInClient(fake).crypto.hpkeOpen({ kid: KID, extKid: EXT_KID, kdf: 'HKDF-SHA384', aead: 'CHACHA20-POLY1305', info, aad, enc, ct: CT });
    expect(result.suite.kem).toBe('X-Wing');
    expect(loginScopes(fake)).toEqual([[`keymgmt:use:${KID}`, `keymgmt:use:${EXT_KID}`]]);
    expect(bearerScope(fake)).toEqual([`keymgmt:use:${KID}`, `keymgmt:use:${EXT_KID}`]);
    expect(body(fake)).toEqual({ kid: KID, ext_kid: EXT_KID, kdf: 'HKDF-SHA384', aead: 'CHACHA20-POLY1305', info: b64(info), aad: b64(aad), enc: b64(enc), ct: b64(CT) });
  });

  // verifies: REQ-OPS-024, REQ-API-005, REQ-API-019
  it.each([
    ['pubkey', { kid: KID, enc: ENC, ct: CT, pubkey: bytes(32) }, 'pubkey'],
    ['kem', { kid: KID, enc: ENC, ct: CT, kem: 'DHKEM-X25519' }, 'kem'],
    ['an empty enc', { kid: KID, enc: bytes(0), ct: CT }, 'enc'],
    ['a 1569-byte enc', { kid: KID, enc: bytes(1569), ct: CT }, 'enc'],
    ['no enc', { kid: KID, ct: CT }, 'enc'],
    ['a 16-byte ct', { kid: KID, enc: ENC, ct: bytes(16) }, 'ct'],
    ['a 2065-byte ct', { kid: KID, enc: ENC, ct: bytes(2065) }, 'ct'],
    ['no ct', { kid: KID, enc: ENC }, 'ct'],
    ['an empty info', { kid: KID, enc: ENC, ct: CT, info: bytes(0) }, 'info'],
    ['a 129-byte info', { kid: KID, enc: ENC, ct: CT, info: bytes(129) }, 'info'],
    ['an empty aad', { kid: KID, enc: ENC, ct: CT, aad: bytes(0) }, 'aad'],
    ['a 257-byte aad', { kid: KID, enc: ENC, ct: CT, aad: bytes(257) }, 'aad'],
    ['extKid equal to kid', { kid: KID, extKid: KID.toUpperCase(), enc: ENC, ct: CT }, 'extKid'],
    ['no kid', { enc: ENC, ct: CT }, 'kid'],
    ['an unknown kdf', { kid: KID, enc: ENC, ct: CT, kdf: 'SHA256' }, 'kdf'],
    ['an unknown aead', { kid: KID, enc: ENC, ct: CT, aead: 'aes128-gcm' }, 'aead'],
  ])('refuses %s, naming the parameter, without any request', async (_name, params, parameter) => {
    await expectRefused((c) => c.crypto.hpkeOpen(params as unknown as HpkeOpenParams), parameter);
  });

  // verifies: REQ-OPS-024, REQ-API-009
  it.each([
    ['mode not base', openReply('DHKEM-X25519', { mode: 'auth' })],
    ['a plaintext one byte longer than ct - 16', openReply('DHKEM-X25519', { plaintext: b64(new Uint8Array([...PLAINTEXT, 0x21])) })],
    ['a plaintext one byte shorter than ct - 16', openReply('DHKEM-X25519', { plaintext: b64(PLAINTEXT.slice(1)) })],
    ['a plaintext that is not base64', openReply('DHKEM-X25519', { plaintext: `${PLAINTEXT_B64}*` })],
    ['a suite of other ids', openReply('DHKEM-X25519', { suite: '0021-0001-0001' })],
    ['X-Wing for one key', openReply('X-Wing')],
    ['no mode', openReply('DHKEM-X25519', { mode: undefined })],
    ['no suite', openReply('DHKEM-X25519', { suite: undefined })],
  ])('raises HemProtocolError for %s, carrying neither the plaintext nor its base64 text', async (_name, reply) => {
    const fake = loginDevice().on('POST', OPEN, reply);
    expectPlaintextFree(await loggedInClient(fake).crypto.hpkeOpen({ kid: KID, enc: ENC, ct: CT }).catch((e: unknown) => e));
  });

  // verifies: REQ-API-009
  it('a 200 reply without plaintext, and a non-JSON 200 reply, carry none of the plaintext into the error', async () => {
    const missing = loginDevice().on('POST', OPEN, { body: { mode: 'base', other: PLAINTEXT_B64, kem: 'DHKEM-X25519' } });
    expectPlaintextFree(await loggedInClient(missing).crypto.hpkeOpen({ kid: KID, enc: ENC, ct: CT }).catch((e: unknown) => e));
    const noField = loginDevice().on('POST', OPEN, { body: { ...suiteOf('DHKEM-X25519'), pt: PLAINTEXT_B64 } });
    expectPlaintextFree(await loggedInClient(noField).crypto.hpkeOpen({ kid: KID, enc: ENC, ct: CT }).catch((e: unknown) => e));
    const broken = loginDevice().on('POST', OPEN, { status: 200, body: `{"mode":"base","plaintext":"${PLAINTEXT_B64}"` });
    expectPlaintextFree(await loggedInClient(broken).crypto.hpkeOpen({ kid: KID, enc: ENC, ct: CT }).catch((e: unknown) => e));
  });

  // verifies: REQ-OPS-024
  it('a 403 names a missing scope and a key without the HPKE flag; a 406 names the authentication causes', async () => {
    const forbidden = loginDevice().on('POST', OPEN, { status: 403 });
    const e403 = await loggedInClient(forbidden).crypto.hpkeOpen({ kid: KID, enc: ENC, ct: CT }).catch((e: unknown) => e);
    expect(e403).toBeInstanceOf(HemForbiddenError);
    expect((e403 as Error).message).toMatch(/scope keymgmt:use/);
    expect((e403 as Error).message).toMatch(/without the HPKE mode flag/);
    const failed = loginDevice().on('POST', OPEN, { status: 406 });
    const e406 = await loggedInClient(failed).crypto.hpkeOpen({ kid: KID, enc: ENC, ct: CT }).catch((e: unknown) => e);
    expect(e406).toBeInstanceOf(HemOperationFailedError);
    expect((e406 as Error).message).toMatch(/ct, info, aad, kdf, aead or the key differ/);
  });

  // verifies: REQ-OPS-024
  it.each([
    [400, HemBadRequestError],
    [404, HemNotFoundError],
    [409, HemDeviceStateError],
  ])('raises for status %i its class', async (status, ErrorClass) => {
    const fake = loginDevice().on('POST', OPEN, { status });
    await expect(loggedInClient(fake).crypto.hpkeOpen({ kid: KID, enc: ENC, ct: CT })).rejects.toThrow(ErrorClass);
  });
});

describe('HPKE over plain HTTP', () => {
  // verifies: REQ-NET-003
  it('seal and open are refused before any request', async () => {
    const fake = loginDevice();
    const client = loggedInClient(fake, { url: 'http://192.168.7.1' });
    await expect(client.crypto.hpkeSeal({ kid: KID, msg: MSG })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.crypto.hpkeSeal({ pubkey: bytes(32), kem: 'DHKEM-X25519', msg: MSG })).rejects.toThrow(HemTlsRequiredError);
    await expect(client.crypto.hpkeOpen({ kid: KID, enc: ENC, ct: CT })).rejects.toThrow(HemTlsRequiredError);
    expect(fake.requests).toHaveLength(0);
  });
});
