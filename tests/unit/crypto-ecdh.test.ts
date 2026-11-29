// ECDH shared secret, and the ECDH-agreed key mode of HMAC, cipher and wrap (M2;
// the firmware 1.3.1 HKDF inputs hkdf_ctx / hkdf_salt, M4).
import { describe, expect, it } from 'vitest';
import {
  type EcdhParams,
  HASH_ALGORITHMS,
  type HemClient,
  HemOperationFailedError,
  HemTlsRequiredError,
  HemValidationError,
  MAX_HKDF_CONTEXT_BYTES,
  MAX_HKDF_SALT_BYTES,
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
  it('raises HemOperationFailedError for 406 (missing peer key or derive failure)', async () => {
    const fake = loginDevice().on('POST', '/api/crypto/ecdh', { status: 406 });
    await expect(loggedInClient(fake).crypto.ecdh({ kid: KID, peer: { extKid: PEER_KID } })).rejects.toThrow(HemOperationFailedError);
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
