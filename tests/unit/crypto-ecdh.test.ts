// ECDH shared secret, and the ECDH-agreed key mode of HMAC, cipher and wrap (M2;
// the firmware 1.3.1 HKDF inputs hkdf_ctx / hkdf_salt, the raw-secret 403 and
// ECDH followed by HKDF on the device, M4).
import { describe, expect, it } from 'vitest';
import {
  ECDH_HKDF_ALGORITHMS,
  type EcdhHkdfParams,
  type EcdhParams,
  HASH_ALGORITHMS,
  HemBadRequestError,
  type HemClient,
  HemDeviceStateError,
  HemForbiddenError,
  HemNotFoundError,
  HemOperationFailedError,
  HemProtocolError,
  HemTlsRequiredError,
  HemValidationError,
  MAX_ECDH_HKDF_DERIVATIONS,
  MAX_HKDF_CONTEXT_BYTES,
  MAX_HKDF_OUTPUT_BYTES,
  MAX_HKDF_SALT_BYTES,
  MIN_HKDF_OUTPUT_BYTES,
} from '../../src/index.js';
import { aesKwUnwrap, agreedKey, agreedKeyLabel, gcmDecrypt } from '../support/agreed-key.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';

const KID = '00112233445566778899aabbccddeeff';
const PEER_KID = 'fedcba9876543210fedcba9876543210';
const PUBKEY = Uint8Array.from([0x02, 0xaa, 0xbb]);
const bytes = (length: number, fill = 0x41): Uint8Array => new Uint8Array(length).fill(fill);
const b64 = (data: Uint8Array): string => btoa(String.fromCharCode(...data));
const IV = bytes(12, 1);
const TAG = bytes(16, 2);
const enc = (text: string): Uint8Array => new TextEncoder().encode(text);
const hex = (text: string): Uint8Array => Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
const unb64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

describe('crypto.ecdh', () => {
  // verifies: REQ-OPS-010, REQ-AUTH-005
  it('posts {kid, ext_kid} with scope keymgmt:use:<kid> of the stored key and returns the secret bytes', async () => {
    const secret = bytes(32, 9);
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { body: { ecdh: b64(secret) } });
    const result = await loggedInClient(fake).crypto.ecdh({ kid: KID.toUpperCase(), peer: { extKid: PEER_KID.toUpperCase() } });
    expect(result).toEqual(secret);
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    const [request] = operationRequests(fake);
    expect(request?.method).toBe('POST');
    expect(request?.url.href).toBe('https://my.ence.do/api/crypto/ecdh');
    expect(request?.json()).toEqual({ kid: KID, ext_kid: PEER_KID });
  });

  // verifies: REQ-OPS-010
  it('sends a raw peer as pubkey and alg when given', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { body: { ecdh: 'AQ==' } });
    await loggedInClient(fake).crypto.ecdh({ kid: KID, peer: { pubkey: PUBKEY }, alg: 'SHA2-384' });
    expect(operationRequests(fake)[0]?.json()).toEqual({ kid: KID, pubkey: 'Aqq7', alg: 'SHA2-384' });
  });

  // verifies: REQ-OPS-010
  it.each(HASH_ALGORITHMS)('accepts digest %s', async (alg) => {
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { body: { ecdh: 'AQ==' } });
    await loggedInClient(fake).crypto.ecdh({ kid: KID, peer: { extKid: PEER_KID }, alg });
    expect((operationRequests(fake)[0]?.json() as { alg: string }).alg).toBe(alg);
  });

  // verifies: REQ-OPS-010, REQ-API-005
  it.each([
    [{ kid: KID, peer: { extKid: PEER_KID, pubkey: PUBKEY } }, 'peer'],
    [{ kid: KID, peer: {} }, 'peer'],
    [{ kid: KID }, 'peer'],
    [{ kid: KID, peer: { pubkey: new Uint8Array(0) } }, 'peer.pubkey'],
    [{ kid: KID, peer: { extKid: PEER_KID }, alg: 'MD5' }, 'alg'],
    [{ kid: 'k', peer: { extKid: PEER_KID } }, 'kid'],
  ])('refuses %j naming %s without any request', async (params, parameter) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake).crypto.ecdh(params as unknown as EcdhParams).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-OPS-010
  it.each([
    [400, HemBadRequestError],
    [404, HemNotFoundError],
    [406, HemOperationFailedError],
    [409, HemDeviceStateError],
  ] as const)('raises the class of a %d (400 key or peer, 404 kid or any ext_kid lookup, 406 computation; OAS 6685-6715)', async (status, ErrorClass) => {
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { status });
    await expect(loggedInClient(fake).crypto.ecdh({ kid: KID, peer: { extKid: PEER_KID } })).rejects.toThrow(ErrorClass);
  });

  // verifies: REQ-OPS-010
  it('a 403 to a raw request (no alg) is HemForbiddenError naming the raw_ecdh_enabled policy and the ECDH_RAW key mode (OAS 6590-6599, 6699-6703)', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { status: 403 });
    const error = await loggedInClient(fake).crypto.ecdh({ kid: KID, peer: { pubkey: PUBKEY } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemForbiddenError);
    const e = error as HemForbiddenError;
    expect(e.status).toBe(403);
    expect(e.operation).toBe('crypto.ecdh');
    expect(e.message).toContain('raw_ecdh_enabled');
    expect(e.message).toContain('ECDH_RAW');
    expect(e.message).toContain('crypto.ecdhHkdf');
  });

  // verifies: REQ-OPS-010
  it('a 403 of the login (the challenge, a clock not set) keeps its own message: the raw-secret reading belongs to the ECDH reply only', async () => {
    const fake = new FakeFetch().always('GET', '/api/auth/token', { status: 403 });
    const error = await loggedInClient(fake).crypto.ecdh({ kid: KID, peer: { pubkey: PUBKEY } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemForbiddenError);
    const e = error as HemForbiddenError;
    expect(e.status).toBe(403);
    expect(e.operation).not.toBe('crypto.ecdh');
    expect(e.message).not.toContain('raw_ecdh_enabled');
    expect(fake.requestsTo('POST', '/api/crypto/ecdh')).toHaveLength(0);
  });

  // verifies: REQ-OPS-010
  it('a 403 to a request with alg is a plain HemForbiddenError: the raw-secret rule does not apply to a digest', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { status: 403 });
    const error = await loggedInClient(fake).crypto.ecdh({ kid: KID, peer: { pubkey: PUBKEY }, alg: 'SHA2-256' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemForbiddenError);
    expect((error as Error).message).not.toContain('raw_ecdh_enabled');
  });

  // verifies: REQ-OPS-010, REQ-API-005
  it.each([...ECDH_HKDF_ALGORITHMS, 'HKDF-SHA3-256', 'SHA1', 'sha2-256', '', 42])('refuses alg %j with no request (the HKDF names belong to crypto.ecdhHkdf)', async (alg) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake)
      .crypto.ecdh({ kid: KID, peer: { extKid: PEER_KID }, alg: alg as never })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('alg');
    if (typeof alg === 'string' && alg.startsWith('HKDF-')) expect((error as Error).message).toContain('crypto.ecdhHkdf');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-OPS-010, REQ-API-005
  it('sends a raw peer key of 70 bytes and refuses one of 71 bytes with no request (OAS 11650-11660)', async () => {
    const fake = loginDevice().always('POST', '/api/crypto/ecdh', { body: { ecdh: 'AQ==' } });
    const client = loggedInClient(fake);
    await client.crypto.ecdh({ kid: KID, peer: { pubkey: bytes(70, 2) } });
    const error = await client.crypto.ecdh({ kid: KID, peer: { pubkey: bytes(71, 2) } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('peer.pubkey');
    expect(operationRequests(fake)).toHaveLength(1);
  });

  // verifies: REQ-OPS-010
  it.each([
    ['P-256', 32],
    ['P-384', 48],
    ['P-521', 66],
    ['X448', 56],
  ])('returns a full-length %s raw secret (%d bytes) as the device sends it (OAS 12352-12356)', async (_curve, length) => {
    const secret = bytes(length, 7);
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { body: { ecdh: b64(secret) } });
    expect(await loggedInClient(fake).crypto.ecdh({ kid: KID, peer: { extKid: PEER_KID } })).toEqual(secret);
  });

  // verifies: REQ-NET-003
  it('is refused over plain HTTP before any request', async () => {
    const fake = loginDevice();
    await expect(loggedInClient(fake, { url: 'http://192.168.7.1' }).crypto.ecdh({ kid: KID, peer: { extKid: PEER_KID } })).rejects.toThrow(HemTlsRequiredError);
    expect(fake.requests).toHaveLength(0);
  });
});

interface AgreedCase {
  name: string;
  path: string;
  reply: Record<string, unknown> | undefined;
  /** The call in agreed-key mode with the given peer and extras. */
  run: (client: HemClient, extra: Record<string, unknown>) => Promise<unknown>;
  /** Body fields besides the peer and the HKDF inputs. */
  base: Record<string, unknown>;
  /** Whether the operation derives through HKDF (takes hkdfCtx and hkdfSalt). */
  hkdf: boolean;
}

const CASES: AgreedCase[] = [
  {
    name: 'hmac',
    path: '/api/crypto/hmac/hash',
    reply: { mac: 'AQ==' },
    run: (c, extra) => c.crypto.hmac({ kid: KID, msg: bytes(1), alg: 'SHA2-256', ...extra }),
    base: { kid: KID, msg: 'QQ==', alg: 'SHA2-256' },
    hkdf: false,
  },
  {
    name: 'hmacVerify',
    path: '/api/crypto/hmac/verify',
    reply: { verified: true },
    run: (c, extra) => c.crypto.hmacVerify({ kid: KID, msg: bytes(1), mac: bytes(32), alg: 'SHA3-512', ...extra }),
    base: { kid: KID, msg: 'QQ==', mac: b64(bytes(32)), alg: 'SHA3-512' },
    hkdf: false,
  },
  {
    name: 'encrypt',
    path: '/api/crypto/cipher/encrypt',
    reply: { ciphertext: 'AQ==', iv: b64(IV), tag: b64(TAG) },
    run: (c, extra) => c.crypto.encrypt({ kid: KID, msg: bytes(1), alg: 'AES256-GCM', ...extra }),
    base: { kid: KID, msg: 'QQ==', alg: 'AES256-GCM' },
    hkdf: true,
  },
  {
    name: 'decrypt',
    path: '/api/crypto/cipher/decrypt',
    reply: { plaintext: 'AQ==' },
    run: (c, extra) => c.crypto.decrypt({ kid: KID, msg: bytes(1), alg: 'AES256-GCM', iv: IV, tag: TAG, ...extra }),
    base: { kid: KID, msg: 'QQ==', alg: 'AES256-GCM', iv: b64(IV), tag: b64(TAG) },
    hkdf: true,
  },
  {
    name: 'wrap',
    path: '/api/crypto/cipher/wrap',
    reply: { wrapped: 'AQ==' },
    run: (c, extra) => c.crypto.wrap({ kid: KID, msg: bytes(16), ...extra }),
    base: { kid: KID, msg: b64(bytes(16)) },
    hkdf: true,
  },
  {
    name: 'unwrap',
    path: '/api/crypto/cipher/unwrap',
    reply: { unwrapped: 'AQ==' },
    run: (c, extra) => c.crypto.unwrap({ kid: KID, msg: bytes(24), ...extra }),
    base: { kid: KID, msg: b64(bytes(24)) },
    hkdf: true,
  },
];

function deviceFor(c: AgreedCase): FakeFetch {
  return loginDevice().always('POST', c.path, c.reply === undefined ? { status: 200 } : { body: c.reply });
}

describe('agreed-key mode', () => {
  // verifies: REQ-OPS-015
  it.each(CASES)('$name: sends a stored peer as ext_kid and a raw peer as pubkey', async (c) => {
    const fake = deviceFor(c);
    const client = loggedInClient(fake);
    await c.run(client, { peer: { extKid: PEER_KID.toUpperCase() } });
    await c.run(client, { peer: { pubkey: PUBKEY } });
    const [stored, raw] = operationRequests(fake);
    expect(stored?.json()).toEqual({ ...c.base, ext_kid: PEER_KID });
    expect(raw?.json()).toEqual({ ...c.base, pubkey: 'Aqq7' });
  });

  // verifies: REQ-OPS-015, REQ-AUTH-005
  it.each(CASES)('$name: the token scope is keymgmt:use:<kid> of the primary key, not of the peer', async (c) => {
    const fake = deviceFor(c);
    await c.run(loggedInClient(fake), { peer: { extKid: PEER_KID } });
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
  });

  // verifies: REQ-OPS-015
  it.each(CASES.filter((c) => c.hkdf))('$name: sends hkdfCtx as hkdf_ctx and hkdfSalt as hkdf_salt (base64, up to 128 bytes each) with a peer, never a ctx field', async (c) => {
    const fake = deviceFor(c);
    const client = loggedInClient(fake);
    await c.run(client, { peer: { extKid: PEER_KID }, hkdfCtx: Uint8Array.from([5, 6]) });
    await c.run(client, { peer: { extKid: PEER_KID }, hkdfSalt: Uint8Array.from([7]) });
    await c.run(client, { peer: { pubkey: PUBKEY }, hkdfCtx: bytes(MAX_HKDF_CONTEXT_BYTES), hkdfSalt: bytes(MAX_HKDF_SALT_BYTES, 3) });
    await c.run(client, { peer: { pubkey: PUBKEY }, hkdfCtx: enc('encedo'), hkdfSalt: enc('encedo-salt') });
    const [ctxOnly, saltOnly, max, nearPrefix] = operationRequests(fake);
    expect(ctxOnly?.json()).toEqual({ ...c.base, ext_kid: PEER_KID, hkdf_ctx: 'BQY=' });
    expect(saltOnly?.json()).toEqual({ ...c.base, ext_kid: PEER_KID, hkdf_salt: 'Bw==' });
    expect(max?.json()).toEqual({ ...c.base, pubkey: 'Aqq7', hkdf_ctx: b64(bytes(MAX_HKDF_CONTEXT_BYTES)), hkdf_salt: b64(bytes(MAX_HKDF_SALT_BYTES, 3)) });
    // Only the context is reserved: "encedo" without the dash, and a salt starting with "encedo-", are sent (OAS 385-387, 11672-11679).
    expect(nearPrefix?.json()).toEqual({ ...c.base, pubkey: 'Aqq7', hkdf_ctx: b64(enc('encedo')), hkdf_salt: b64(enc('encedo-salt')) });
    for (const request of operationRequests(fake)) expect(request.json()).not.toHaveProperty('ctx');
  });

  // verifies: REQ-OPS-015, REQ-API-005, REQ-API-019
  it.each(CASES)('$name: both peer forms, HKDF inputs without a peer, empty, too long or reserved, or the 0.2.1 ctx raise HemValidationError with no request', async (c) => {
    const fake = loginDevice();
    const client = loggedInClient(fake);
    const refused = async (extra: Record<string, unknown>, parameter: string): Promise<void> => {
      const error = await c.run(client, extra).catch((e: unknown) => e);
      expect(error, `${c.name} ${parameter} ${JSON.stringify(Object.keys(extra))}`).toBeInstanceOf(HemValidationError);
      expect((error as HemValidationError).parameter).toBe(parameter);
    };
    await refused({ peer: { extKid: PEER_KID, pubkey: PUBKEY } }, 'peer');
    await refused({ peer: {} }, 'peer');
    await refused({ hkdfCtx: bytes(1) }, 'hkdfCtx');
    await refused({ hkdfSalt: bytes(1) }, 'hkdfSalt');
    // The 0.2.1 name: the device would ignore it (OAS 85-86), so it is refused rather than dropped.
    await refused({ peer: { extKid: PEER_KID }, ctx: bytes(1) }, 'ctx');
    await refused({ ctx: bytes(1) }, 'ctx');
    if (c.hkdf) {
      await refused({ peer: { extKid: PEER_KID }, hkdfCtx: bytes(0) }, 'hkdfCtx');
      await refused({ peer: { extKid: PEER_KID }, hkdfCtx: bytes(MAX_HKDF_CONTEXT_BYTES + 1) }, 'hkdfCtx');
      await refused({ peer: { extKid: PEER_KID }, hkdfCtx: 'text' }, 'hkdfCtx');
      await refused({ peer: { extKid: PEER_KID }, hkdfCtx: enc('encedo-') }, 'hkdfCtx');
      await refused({ peer: { pubkey: PUBKEY }, hkdfCtx: enc('encedo-encrypt:v1:aes256-gcm:') }, 'hkdfCtx');
      await refused({ peer: { extKid: PEER_KID }, hkdfSalt: bytes(0) }, 'hkdfSalt');
      await refused({ peer: { extKid: PEER_KID }, hkdfSalt: bytes(MAX_HKDF_SALT_BYTES + 1) }, 'hkdfSalt');
      await refused({ peer: { extKid: PEER_KID }, hkdfSalt: 'salt' }, 'hkdfSalt');
    } else {
      // HMAC keys with the raw secret (OAS 11724-11749): no HKDF inputs at all.
      await refused({ peer: { extKid: PEER_KID }, hkdfCtx: bytes(1) }, 'hkdfCtx');
      await refused({ peer: { extKid: PEER_KID }, hkdfSalt: bytes(1) }, 'hkdfSalt');
    }
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-OPS-015
  it('the HKDF limits are 128 bytes each (OAS 11662-11679)', () => {
    expect(MAX_HKDF_CONTEXT_BYTES).toBe(128);
    expect(MAX_HKDF_SALT_BYTES).toBe(128);
  });

  // verifies: REQ-OPS-015, REQ-API-005
  it.each(CASES)('$name: a raw peer key of 70 bytes is sent, one of 71 bytes refused with no request (OAS 11650-11660)', async (c) => {
    const fake = deviceFor(c);
    const client = loggedInClient(fake);
    await c.run(client, { peer: { pubkey: bytes(70, 2) } });
    expect((operationRequests(fake)[0]?.json() as { pubkey: string }).pubkey).toBe(b64(bytes(70, 2)));
    const error = await c.run(client, { peer: { pubkey: bytes(71, 2) } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('peer.pubkey');
    expect(operationRequests(fake)).toHaveLength(1);
  });

  // verifies: REQ-OPS-015
  it('HMAC in the agreed-key mode needs alg, refuses the HKDF inputs, and refuses alg with a stored key', async () => {
    const fake = loginDevice();
    const client = loggedInClient(fake);
    const cases: [() => Promise<unknown>, string][] = [
      [() => client.crypto.hmac({ kid: KID, msg: bytes(1), peer: { extKid: PEER_KID } }), 'alg'],
      [() => client.crypto.hmacVerify({ kid: KID, msg: bytes(1), mac: bytes(32), peer: { extKid: PEER_KID } }), 'alg'],
      [() => client.crypto.hmac({ kid: KID, msg: bytes(1), peer: { extKid: PEER_KID }, alg: 'SHA2-256', hkdfCtx: bytes(1) as never }), 'hkdfCtx'],
      [() => client.crypto.hmacVerify({ kid: KID, msg: bytes(1), mac: bytes(32), peer: { extKid: PEER_KID }, alg: 'SHA2-256', hkdfSalt: bytes(1) as never }), 'hkdfSalt'],
      [() => client.crypto.hmac({ kid: KID, msg: bytes(1), alg: 'SHA2-256' }), 'alg'],
      [() => client.crypto.hmacVerify({ kid: KID, msg: bytes(1), mac: bytes(32), alg: 'SHA2-256' }), 'alg'],
      [() => client.crypto.hmac({ kid: KID, msg: bytes(1), peer: { extKid: PEER_KID }, alg: 'SHA1' as never }), 'alg'],
    ];
    for (const [run, parameter] of cases) {
      const error = await run().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HemValidationError);
      expect((error as HemValidationError).parameter).toBe(parameter);
    }
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-OPS-001, REQ-OPS-015
  it('HMAC with a stored key still sends no alg and no peer (M1 behaviour unchanged)', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/hash', { body: { mac: 'AQ==' } });
    await loggedInClient(fake).crypto.hmac({ kid: KID, msg: bytes(1) });
    expect(operationRequests(fake)[0]?.json()).toEqual({ kid: KID, msg: 'QQ==' });
  });
});

/**
 * A fixed agreed-key case: the X25519 secret of RFC 7748 §6.1 (Alice and
 * Bob), and the device's derivation (OAS 6008-6009, 6313-6314) computed
 * once with OpenSSL through `node:crypto` (`hkdfSync('sha512')`,
 * `aes-256-gcm`, `id-aes256-wrap`), the two keys checked again with an
 * independent HKDF in Python's `hmac` module.
 */
const FIXTURE = {
  secret: hex('4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742'),
  bobPublic: hex('de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f'),
  hkdfCtx: enc('tenant-42'),
  hkdfSalt: enc('EHEMTEST salt'),
  // HKDF-SHA512(secret, salt, "encedo-encrypt:v1:aes256-gcm:" || ctx, 32)
  encryptKey: hex('fb2a7cd98ca2f304ea0077b7f55674c97a70bd425993dceb23933f57cfe7f694'),
  msg: enc('EHEMTEST agreed-key fixture'),
  aad: enc('EHEMTEST aad'),
  iv: hex('000102030405060708090a0b'),
  ciphertext: hex('f2996a66d604aff08e463214969a4d9e4036a429822b4563d9ed53'),
  tag: hex('4bc7cef7c5e8d2f5567e5ccbb52251ef'),
  // HKDF-SHA512(secret, no salt, "encedo-wrap:v1:aes256:" || ctx, 32)
  kek: hex('88826d071fde3996861e5efa8a92f1280a830bd58cb960abdb043b68f79b1e91'),
  dataKey: bytes(32, 0x5a),
  wrapped: hex('54789e2752737de7c121d24d355e6ec1bb51c1121f4431725a48e8b9dff029112ce0b3c02783c82c'),
};

describe('error messages of the agreed-key HMAC', () => {
  // verifies: REQ-OPS-015, REQ-API-002
  it.each([
    ['extKid', { extKid: PEER_KID }],
    ['pubkey', { pubkey: PUBKEY }],
  ] as const)('a 406 of crypto.hmac with a %s peer keeps the class, status, operation and body, and names the agreed-key readings, not the stored-key ones', async (_form, peer) => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/hash', { status: 406, body: { note: 'from the device' } });
    const error = await loggedInClient(fake).crypto.hmac({ kid: KID, msg: bytes(1), alg: 'SHA2-256', peer }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemOperationFailedError);
    const e = error as HemOperationFailedError;
    expect(e.status).toBe(406);
    expect(e.operation).toBe('crypto.hmac');
    expect(e.body).toEqual({ note: 'from the device' });
    expect(e.message).toMatch(/^crypto\.hmac: HTTP 406 \(operation failed\): with a peer/);
    for (const text of [
      'an unknown kid or a key repository that is not ready',
      'a kid that is not an ECDH private key',
      'an ext_kid not found, without ECDH or on another curve',
      'a peer key of the wrong length or not a valid point',
      'an ECDH or HMAC failure',
    ]) {
      expect(e.message, text).toContain(text);
    }
    expect(e.message).not.toContain('not an HMAC key');
    expect(e.message).not.toContain('without a peer');
  });

  // verifies: REQ-OPS-015, REQ-OPS-005
  it('a 404 of crypto.hmacVerify with a peer keeps the plain message: in this mode every key failure is false (OAS 5491-5494)', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/hmac/verify', { status: 404 });
    const error = await loggedInClient(fake).crypto.hmacVerify({ kid: KID, msg: bytes(1), mac: bytes(32), alg: 'SHA2-256', peer: { extKid: PEER_KID } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemNotFoundError);
    expect((error as HemNotFoundError).message).toBe('crypto.hmacVerify: HTTP 404 (not found)');
  });
});

describe('the agreed-key derivation, reproduced locally with Web Crypto', () => {
  // verifies: REQ-OPS-015
  it('labels: encedo-encrypt:v1:<alg in lower case>: and encedo-wrap:v1:aes<bits>:', () => {
    expect(agreedKeyLabel('AES256-GCM')).toBe('encedo-encrypt:v1:aes256-gcm:');
    expect(agreedKeyLabel('CHACHA20-POLY1305')).toBe('encedo-encrypt:v1:chacha20-poly1305:');
    expect(agreedKeyLabel('AES128-CBC')).toBe('encedo-encrypt:v1:aes128-cbc:');
    expect(agreedKeyLabel('AES192')).toBe('encedo-wrap:v1:aes192:');
  });

  // verifies: REQ-OPS-015
  it('decrypts the GCM output of an encrypt sent with hkdfCtx and hkdfSalt under the key derived from the fixture secret', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/cipher/encrypt', { body: { ciphertext: b64(FIXTURE.ciphertext), iv: b64(FIXTURE.iv), tag: b64(FIXTURE.tag) } });
    const out = await loggedInClient(fake).crypto.encrypt({
      kid: KID,
      msg: FIXTURE.msg,
      alg: 'AES256-GCM',
      aad: FIXTURE.aad,
      peer: { pubkey: FIXTURE.bobPublic },
      hkdfCtx: FIXTURE.hkdfCtx,
      hkdfSalt: FIXTURE.hkdfSalt,
    });
    const body = operationRequests(fake)[0]?.json() as Record<string, string>;
    expect(body).toEqual({
      kid: KID,
      msg: b64(FIXTURE.msg),
      alg: 'AES256-GCM',
      aad: b64(FIXTURE.aad),
      pubkey: b64(FIXTURE.bobPublic),
      hkdf_ctx: b64(FIXTURE.hkdfCtx),
      hkdf_salt: b64(FIXTURE.hkdfSalt),
    });
    // The key comes from what the library sent, so a field it dropped or renamed would change it.
    const key = await agreedKey(FIXTURE.secret, body['alg'] as string, { hkdfCtx: unb64(body['hkdf_ctx'] as string), hkdfSalt: unb64(body['hkdf_salt'] as string) });
    expect(key).toEqual(FIXTURE.encryptKey);
    expect(await gcmDecrypt(key, out.iv, out.ciphertext, out.tag as Uint8Array, FIXTURE.aad)).toEqual(FIXTURE.msg);
    // Without the context or the salt the key differs (domain separation; OAS 11662-11679).
    expect(await agreedKey(FIXTURE.secret, 'AES256-GCM', { hkdfSalt: FIXTURE.hkdfSalt })).not.toEqual(FIXTURE.encryptKey);
    expect(await agreedKey(FIXTURE.secret, 'AES256-GCM', { hkdfCtx: FIXTURE.hkdfCtx })).not.toEqual(FIXTURE.encryptKey);
  });

  // verifies: REQ-OPS-015
  it('unwraps the output of a wrap sent with hkdfCtx with Web Crypto AES-KW under the KEK derived with encedo-wrap:v1:aes256:', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/cipher/wrap', { body: { wrapped: b64(FIXTURE.wrapped) } });
    const wrapped = await loggedInClient(fake).crypto.wrap({ kid: KID, msg: FIXTURE.dataKey, alg: 'AES256', peer: { pubkey: FIXTURE.bobPublic }, hkdfCtx: FIXTURE.hkdfCtx });
    const body = operationRequests(fake)[0]?.json() as Record<string, string>;
    expect(body).toEqual({ kid: KID, msg: b64(FIXTURE.dataKey), alg: 'AES256', pubkey: b64(FIXTURE.bobPublic), hkdf_ctx: b64(FIXTURE.hkdfCtx) });
    const kek = await agreedKey(FIXTURE.secret, 'AES256', { hkdfCtx: unb64(body['hkdf_ctx'] as string) });
    expect(kek).toEqual(FIXTURE.kek);
    expect(await aesKwUnwrap(kek, wrapped)).toEqual(FIXTURE.dataKey);
  });
});

describe('secret replies of crypto.ecdh and crypto.ecdhHkdf', () => {
  const SECRET = enc('EHEMTEST ecdh shared secret value');
  const SECRET_B64 = b64(SECRET);
  const secretFree = (error: unknown): void => {
    expect(error).toBeInstanceOf(HemProtocolError);
    const e = error as HemProtocolError;
    const texts = [e.message, JSON.stringify(e), JSON.stringify(Object.entries(e)), String(e.stack), JSON.stringify(e.body ?? null), String(e.bodyText ?? ''), String(e.cause ?? '')];
    for (const text of texts) {
      expect(text).not.toContain(SECRET_B64);
      expect(text).not.toContain('EHEMTEST ecdh shared secret value');
    }
    expect(e.body).toBeUndefined();
    expect(e.bodyText).toBeUndefined();
    expect(e.cause).toBeUndefined();
  };
  const runs = [
    { name: 'ecdh', run: (fake: FakeFetch) => loggedInClient(fake).crypto.ecdh({ kid: KID, peer: { extKid: PEER_KID } }) },
    { name: 'ecdhHkdf', run: (fake: FakeFetch) => loggedInClient(fake).crypto.ecdhHkdf({ kid: KID, peer: { extKid: PEER_KID }, alg: 'HKDF-SHA2-256', derivations: [{ length: SECRET.length }] }) },
  ];

  // verifies: REQ-API-009
  it.each(runs)('$name: a 200 reply without the required field carries none of the secret into the error', async ({ run }) => {
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { body: { secret: SECRET_B64, outputs: [SECRET_B64] } });
    secretFree(await run(fake).catch((e: unknown) => e));
  });

  // verifies: REQ-API-009
  it.each(runs)('$name: a non-JSON 200 reply carries none of the secret into the error', async ({ run }) => {
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { status: 200, body: `{"ecdh":"${SECRET_B64}", "hkdf":["${SECRET_B64}"]` });
    secretFree(await run(fake).catch((e: unknown) => e));
  });

  // verifies: REQ-API-009, REQ-OPS-016
  it.each([
    ['carries ecdh beside hkdf', { hkdf: [SECRET_B64], ecdh: SECRET_B64 }],
    ['has more outputs than derivations', { hkdf: [SECRET_B64, SECRET_B64] }],
    ['has an output of another length', { hkdf: [b64(SECRET.subarray(1))] }],
    ['has an output that is not base64', { hkdf: [`${SECRET_B64}*`] }],
  ])('ecdhHkdf: a reply that %s carries none of the outputs into the error', async (_what, reply) => {
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { body: reply });
    secretFree(await runs[1]?.run(fake).catch((e: unknown) => e));
  });
});

/** An ecdhHkdf device: one output per `hkdf_args` item, of its length (fill byte = item number), as OAS 12357-12362. */
function hkdfDevice(): FakeFetch {
  const defaults: Record<string, number> = { 'HKDF-SHA2-256': 32, 'HKDF-SHA2-384': 48, 'HKDF-SHA2-512': 64 };
  return loginDevice().always('POST', '/api/crypto/ecdh', (request) => {
    const body = request.json() as { alg: string; hkdf_args: { hkdf_len?: number }[] };
    return { body: { hkdf: body.hkdf_args.map((item, i) => b64(bytes(item.hkdf_len ?? defaults[body.alg] ?? 0, i + 1))) } };
  });
}

const HKDF_BASE = { kid: KID, peer: { extKid: PEER_KID }, alg: 'HKDF-SHA2-256' } as const;

describe('crypto.ecdhHkdf', () => {
  // verifies: REQ-OPS-016, REQ-AUTH-005
  it('posts {kid, ext_kid, alg, hkdf_args} with scope keymgmt:use:<kid>, each item with only the fields given, and returns the outputs in item order', async () => {
    const fake = hkdfDevice();
    const salt = enc('EHEMTEST salt');
    const info = enc('EHEMTEST info');
    const outputs = await loggedInClient(fake).crypto.ecdhHkdf({
      kid: KID.toUpperCase(),
      peer: { extKid: PEER_KID.toUpperCase() },
      alg: 'HKDF-SHA2-256',
      derivations: [{ salt, info }, { length: 16 }, {}, { info, length: 128 }],
    });
    expect(loginScopes(fake)).toEqual([`keymgmt:use:${KID}`]);
    const [request] = operationRequests(fake);
    expect(request?.url.href).toBe('https://my.ence.do/api/crypto/ecdh');
    expect(request?.json()).toEqual({
      kid: KID,
      ext_kid: PEER_KID,
      alg: 'HKDF-SHA2-256',
      hkdf_args: [{ hkdf_salt: b64(salt), hkdf_ctx: b64(info) }, { hkdf_len: 16 }, {}, { hkdf_ctx: b64(info), hkdf_len: 128 }],
    });
    // Never the single hkdf_* fields beside hkdf_args (OAS 12336-12346).
    for (const field of ['hkdf_salt', 'hkdf_ctx', 'hkdf_len']) expect(request?.json()).not.toHaveProperty(field);
    expect(outputs).toEqual([bytes(32, 1), bytes(16, 2), bytes(32, 3), bytes(128, 4)]);
  });

  // verifies: REQ-OPS-016
  it('sends one derivation as a one-item hkdf_args, and a raw peer as pubkey', async () => {
    const fake = hkdfDevice();
    const outputs = await loggedInClient(fake).crypto.ecdhHkdf({ kid: KID, peer: { pubkey: PUBKEY }, alg: 'HKDF-SHA2-512', derivations: [{}] });
    expect(operationRequests(fake)[0]?.json()).toEqual({ kid: KID, pubkey: 'Aqq7', alg: 'HKDF-SHA2-512', hkdf_args: [{}] });
    expect(outputs).toEqual([bytes(64, 1)]);
  });

  // verifies: REQ-OPS-016
  it.each([
    ['HKDF-SHA2-256', 32],
    ['HKDF-SHA2-384', 48],
    ['HKDF-SHA2-512', 64],
  ] as const)('%s: an output without a length is %d bytes (the hash length, OAS 12268-12274)', async (alg, length) => {
    const fake = hkdfDevice();
    const [output] = await loggedInClient(fake).crypto.ecdhHkdf({ ...HKDF_BASE, alg, derivations: [{}] });
    expect(output).toHaveLength(length);
  });

  // verifies: REQ-OPS-016, REQ-API-005
  it('eight derivations with the largest salt and info fit the body limits (7300 bytes, 128 tokens, 8 levels) and are sent', async () => {
    const fake = hkdfDevice();
    const full = { salt: bytes(MAX_HKDF_SALT_BYTES, 5), info: bytes(MAX_HKDF_CONTEXT_BYTES, 6), length: MAX_HKDF_OUTPUT_BYTES };
    const outputs = await loggedInClient(fake).crypto.ecdhHkdf({ ...HKDF_BASE, peer: { pubkey: bytes(67, 2) }, derivations: Array.from({ length: MAX_ECDH_HKDF_DERIVATIONS }, () => full) });
    expect(outputs).toHaveLength(8);
    const text = operationRequests(fake)[0]?.text() ?? '';
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(7300);
    expect((operationRequests(fake)[0]?.json() as { hkdf_args: unknown[] }).hkdf_args).toHaveLength(8);
  });

  // verifies: REQ-OPS-016
  it('the limits: 8 derivations, outputs of 16 to 128 bytes', () => {
    expect(MAX_ECDH_HKDF_DERIVATIONS).toBe(8);
    expect(MIN_HKDF_OUTPUT_BYTES).toBe(16);
    expect(MAX_HKDF_OUTPUT_BYTES).toBe(128);
    expect(ECDH_HKDF_ALGORITHMS).toEqual(['HKDF-SHA2-256', 'HKDF-SHA2-384', 'HKDF-SHA2-512']);
  });

  // verifies: REQ-OPS-016, REQ-API-005, REQ-API-019
  it.each([
    [{ ...HKDF_BASE, alg: 'SHA2-256' }, 'alg'],
    [{ ...HKDF_BASE, alg: 'HKDF-SHA3-256' }, 'alg'],
    [{ ...HKDF_BASE, alg: undefined }, 'alg'],
    [{ ...HKDF_BASE, derivations: [] }, 'derivations'],
    [{ ...HKDF_BASE, derivations: Array.from({ length: 9 }, () => ({})) }, 'derivations'],
    [{ ...HKDF_BASE, derivations: undefined }, 'derivations'],
    [{ ...HKDF_BASE, derivations: {} }, 'derivations'],
    [{ ...HKDF_BASE, derivations: [null] }, 'derivations[0]'],
    [{ ...HKDF_BASE, derivations: [{}, []] }, 'derivations[1]'],
    [{ ...HKDF_BASE, derivations: [{}, 'x'] }, 'derivations[1]'],
    [{ ...HKDF_BASE, derivations: [{ salt: bytes(0) }] }, 'derivations[0].salt'],
    [{ ...HKDF_BASE, derivations: [{ salt: bytes(129) }] }, 'derivations[0].salt'],
    [{ ...HKDF_BASE, derivations: [{ salt: 'salt' }] }, 'derivations[0].salt'],
    [{ ...HKDF_BASE, derivations: [{ info: bytes(0) }] }, 'derivations[0].info'],
    [{ ...HKDF_BASE, derivations: [{ info: bytes(129) }] }, 'derivations[0].info'],
    [{ ...HKDF_BASE, derivations: [{}, { info: enc('encedo-') }] }, 'derivations[1].info'],
    [{ ...HKDF_BASE, derivations: [{ info: enc('encedo-derive:v1:aes256') }] }, 'derivations[0].info'],
    [{ ...HKDF_BASE, derivations: [{ length: 15 }] }, 'derivations[0].length'],
    [{ ...HKDF_BASE, derivations: [{ length: 129 }] }, 'derivations[0].length'],
    [{ ...HKDF_BASE, derivations: [{ length: 16.5 }] }, 'derivations[0].length'],
    [{ ...HKDF_BASE, derivations: [{ length: '32' }] }, 'derivations[0].length'],
    [{ ...HKDF_BASE, derivations: [{ length: Number.NaN }] }, 'derivations[0].length'],
    [{ ...HKDF_BASE, peer: { extKid: PEER_KID, pubkey: PUBKEY }, derivations: [{}] }, 'peer'],
    [{ ...HKDF_BASE, peer: {}, derivations: [{}] }, 'peer'],
    [{ ...HKDF_BASE, peer: undefined, derivations: [{}] }, 'peer'],
    [{ ...HKDF_BASE, peer: { pubkey: bytes(0) }, derivations: [{}] }, 'peer.pubkey'],
    [{ ...HKDF_BASE, peer: { pubkey: bytes(71) }, derivations: [{}] }, 'peer.pubkey'],
    [{ ...HKDF_BASE, kid: 'k', derivations: [{}] }, 'kid'],
  ])('refuses %j naming %s with no request', async (params, parameter) => {
    const fake = loginDevice();
    const error = await loggedInClient(fake)
      .crypto.ecdhHkdf(params as unknown as EcdhHkdfParams)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-OPS-016
  it('sends an info of "encedo" (no dash) and a salt starting with "encedo-": only the info prefix "encedo-" is reserved (OAS 385-387)', async () => {
    const fake = hkdfDevice();
    await loggedInClient(fake).crypto.ecdhHkdf({ ...HKDF_BASE, derivations: [{ info: enc('encedo'), salt: enc('encedo-salt') }] });
    expect((operationRequests(fake)[0]?.json() as { hkdf_args: unknown[] }).hkdf_args).toEqual([{ hkdf_ctx: b64(enc('encedo')), hkdf_salt: b64(enc('encedo-salt')) }]);
  });

  // verifies: REQ-OPS-016
  it.each([
    ['carries ecdh beside hkdf', { hkdf: [b64(bytes(32))], ecdh: b64(bytes(32)) }],
    ['has no hkdf', { ecdh: b64(bytes(32)) }],
    ['has an hkdf that is not an array', { hkdf: b64(bytes(32)) }],
    ['has fewer outputs than derivations', { hkdf: [] }],
    ['has more outputs than derivations', { hkdf: [b64(bytes(32)), b64(bytes(32))] }],
    ['has an output of another length than the default', { hkdf: [b64(bytes(31))] }],
    ['has an output that is not a string', { hkdf: [32] }],
    ['has an output that is not base64', { hkdf: ['@@@@'] }],
  ])('a reply that %s is HemProtocolError', async (_what, reply) => {
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { body: reply });
    const error = await loggedInClient(fake).crypto.ecdhHkdf({ ...HKDF_BASE, derivations: [{}] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as HemProtocolError).operation).toBe('crypto.ecdhHkdf');
  });

  // verifies: REQ-OPS-016
  it('an output of another length than the one requested is HemProtocolError', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { body: { hkdf: [b64(bytes(32)), b64(bytes(32))] } });
    const error = await loggedInClient(fake).crypto.ecdhHkdf({ ...HKDF_BASE, derivations: [{}, { length: 40 }] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as Error).message).toContain('output 1');
  });

  // verifies: REQ-OPS-016
  it.each([
    [400, HemBadRequestError],
    [403, HemForbiddenError],
    [404, HemNotFoundError],
    [406, HemOperationFailedError],
    [409, HemDeviceStateError],
  ] as const)('raises the class of a %d (as crypto.ecdh; 406 also for a failed HKDF)', async (status, ErrorClass) => {
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { status });
    const error = await loggedInClient(fake).crypto.ecdhHkdf({ ...HKDF_BASE, derivations: [{}] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorClass);
    // The raw-secret rule does not apply: the secret never leaves the device (OAS 6590-6599).
    expect((error as Error).message).not.toContain('raw_ecdh_enabled');
  });

  // verifies: REQ-NET-003
  it('is refused over plain HTTP before any request', async () => {
    const fake = loginDevice();
    await expect(loggedInClient(fake, { url: 'http://192.168.7.1' }).crypto.ecdhHkdf({ ...HKDF_BASE, derivations: [{}] })).rejects.toThrow(HemTlsRequiredError);
    expect(fake.requests).toHaveLength(0);
  });

  /**
   * RFC 5869 Appendix A.1 (HKDF-SHA256): IKM 22 bytes of 0x0b, salt
   * 0x00..0x0c, info 0xf0..0xf9, L 42. The device's HKDF is RFC 5869 with the
   * ECDH secret as IKM (OAS 12304-12312); the fields the library sends,
   * decoded, must give the vector's OKM under Web Crypto HKDF.
   */
  // verifies: REQ-OPS-016
  it('the salt, info and length sent reproduce RFC 5869 A.1 with Web Crypto HKDF-SHA256', async () => {
    const ikm = bytes(22, 0x0b);
    const salt = Uint8Array.from({ length: 13 }, (_, i) => i);
    const info = Uint8Array.from({ length: 10 }, (_, i) => 0xf0 + i);
    const okm = hex('3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865');
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { body: { hkdf: [b64(okm)] } });
    const [output] = await loggedInClient(fake).crypto.ecdhHkdf({ ...HKDF_BASE, derivations: [{ salt, info, length: 42 }] });
    const item = (operationRequests(fake)[0]?.json() as { hkdf_args: { hkdf_salt: string; hkdf_ctx: string; hkdf_len: number }[] }).hkdf_args[0];
    const key = await crypto.subtle.importKey('raw', new Uint8Array(ikm), 'HKDF', false, ['deriveBits']);
    const local = new Uint8Array(
      await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(unb64(item?.hkdf_salt ?? '')), info: new Uint8Array(unb64(item?.hkdf_ctx ?? '')) }, key, (item?.hkdf_len ?? 0) * 8),
    );
    expect(local).toEqual(okm);
    expect(output).toEqual(okm);
  });
});
