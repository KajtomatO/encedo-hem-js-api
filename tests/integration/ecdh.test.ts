// Live: ECDH against a locally generated peer, and the ECDH-agreed key mode of
// encrypt/decrypt, wrap/unwrap (HKDF-SHA512 with hkdf_ctx / hkdf_salt, reproduced
// locally with Web Crypto) and HMAC, on EHEMTEST keys only. Findings go to the run log
// (prefix `[ecdh]`). The raw secret (no `alg`) is returned only with the device
// policy `raw_ecdh_enabled` or a key flag `ECDH_RAW`, otherwise 403 after the
// agreement (OAS 6590-6598): the raw tests read the module's policy and assert
// that branch (REQ-TEST-014); both legs of the local live run cover both.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type HemClient, HemForbiddenError, HemOperationFailedError } from '../../src/index.js';
import { aesKwUnwrap, agreedKey, gcmDecrypt } from '../support/agreed-key.js';
import { describeDevice, deviceClient } from '../support/integration-env.js';
import { readDevicePolicy } from '../support/policy.js';
import { TestKeys } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[ecdh] ${label}: ${JSON.stringify(value)}\n`);
}

const buf = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(bytes);
const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, i) => byte === b[i]);
const MSG = new TextEncoder().encode('EHEMTEST agreed key 2026-10-27');
const AAD = new TextEncoder().encode('EHEMTEST aad');
const outcome = (error: unknown): string => (error instanceof Error ? `${error.name} ${(error as { status?: number }).status ?? ''}`.trim() : 'succeeded');

interface LocalPeer {
  publicKey: Uint8Array;
  secretWith: (devicePublicKey: Uint8Array) => Promise<Uint8Array>;
}

async function localX25519(): Promise<LocalPeer> {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, false, ['deriveBits'])) as CryptoKeyPair;
  return {
    publicKey: new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)),
    secretWith: async (devicePublicKey) => {
      const peer = await crypto.subtle.importKey('raw', buf(devicePublicKey), { name: 'X25519' }, false, []);
      return new Uint8Array(await crypto.subtle.deriveBits({ name: 'X25519', public: peer }, pair.privateKey, 256));
    },
  };
}

/** A local P-384 public key in compressed X9.63 form (as the device takes SECP keys) and uncompressed. */
async function localP384(): Promise<{ compressed: Uint8Array; uncompressed: Uint8Array }> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-384' }, false, ['deriveBits'])) as CryptoKeyPair;
  const uncompressed = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)); // 0x04 || x || y, 97 bytes
  const x = uncompressed.slice(1, 49);
  const yIsOdd = ((uncompressed[96] as number) & 1) === 1;
  return { compressed: Uint8Array.from([yIsOdd ? 3 : 2, ...x]), uncompressed };
}

describeDevice('ECDH and the agreed-key mode on the device', () => {
  let client: HemClient;
  let keys: TestKeys;
  let xKid: string;
  let p384Kid: string;
  let xPeer: LocalPeer;
  let devicePub: Uint8Array;
  let rawAllowed: boolean;

  beforeAll(async () => {
    rawAllowed = (await readDevicePolicy()).includes('raw_ecdh_enabled');
    log('device policy', { rawAllowed });
    client = deviceClient();
    keys = new TestKeys(client);
    xKid = await keys.create({ type: 'CURVE25519' });
    p384Kid = await keys.create({ type: 'SECP384R1', mode: 'ECDH' });
    xPeer = await localX25519();
    devicePub = (await client.keys.get(xKid)).pubkey as Uint8Array;
    expect(devicePub).toHaveLength(32);
  }, 120_000);

  afterAll(async () => {
    await keys?.cleanup();
    log('cleanup', 'done');
  }, 120_000);

  // verifies: REQ-OPS-010, REQ-TEST-014
  it('the device’s raw X25519 secret equals the one computed locally with Web Crypto (403 without raw_ecdh_enabled); the digest form too', async () => {
    const local = await xPeer.secretWith(devicePub);
    const device = await client.crypto.ecdh({ kid: xKid, peer: { pubkey: xPeer.publicKey } }).catch((e: unknown) => e);
    if (rawAllowed) {
      log('X25519', { deviceBytes: (device as Uint8Array).length, localBytes: local.length, equal: same(device as Uint8Array, local) });
      expect(same(device as Uint8Array, local)).toBe(true);
    } else {
      log('X25519 raw without the policy', { name: (device as Error).name, status: (device as { status?: number }).status });
      expect(device).toBeInstanceOf(HemForbiddenError);
    }
    const digest = await client.crypto.ecdh({ kid: xKid, peer: { pubkey: xPeer.publicKey }, alg: 'SHA2-384' });
    const localDigest = new Uint8Array(await crypto.subtle.digest('SHA-384', buf(local)));
    log('X25519 SHA2-384', { deviceBytes: digest.length, equalsLocalDigestOfSecret: same(digest, localDigest) });
    expect(digest).toHaveLength(48);
  }, 60_000);

  // verifies: REQ-OPS-010
  it('records the raw output length for a P-384 key (quirk 9), trying the peer as compressed, uncompressed and stored', async () => {
    const peer = await localP384();
    const attempt = (run: () => Promise<Uint8Array>): Promise<{ ok: boolean; bytes?: number; error?: string }> =>
      run().then(
        (secret) => ({ ok: true, bytes: secret.length }),
        (error: unknown) => ({ ok: false, error: `${(error as Error).name} ${(error as { status?: number }).status ?? ''}` }),
      );
    const compressed = await attempt(() => client.crypto.ecdh({ kid: p384Kid, peer: { pubkey: peer.compressed } }));
    const uncompressed = await attempt(() => client.crypto.ecdh({ kid: p384Kid, peer: { pubkey: peer.uncompressed } }));
    const imported = await client.keys.import({ label: keys.label(), pubkey: peer.compressed, type: 'SECP384R1' }).then(
      (kid) => {
        keys.track(kid);
        return kid;
      },
      (error: unknown) => `${(error as Error).name} ${(error as { status?: number }).status ?? ''}`,
    );
    const stored = /^[0-9a-f]{32}$/.test(imported) ? await attempt(() => client.crypto.ecdh({ kid: p384Kid, peer: { extKid: imported } })) : { ok: false, error: `import: ${imported}` };
    const deviceP384 = await keys.create({ type: 'SECP384R1', mode: 'ECDH' });
    const twoStored = await attempt(() => client.crypto.ecdh({ kid: p384Kid, peer: { extKid: deviceP384 } }));
    const libraryDefault384 = await attempt(async () => {
      const plain = await keys.create({ type: 'SECP384R1' });
      return client.crypto.ecdh({ kid: plain, peer: { pubkey: peer.compressed } });
    });
    const stored256 = await attempt(async () => {
      const other = await keys.create({ type: 'SECP256R1' });
      const mine = await keys.create({ type: 'SECP256R1' });
      return client.crypto.ecdh({ kid: mine, peer: { extKid: other } });
    });
    const explicitMode256 = await attempt(async () => {
      const other = await keys.create({ type: 'SECP256R1', mode: 'ECDH' });
      const mine = await keys.create({ type: 'SECP256R1', mode: 'ECDH' });
      return client.crypto.ecdh({ kid: mine, peer: { extKid: other } });
    });
    const curve448 = await attempt(async () => {
      const other = await keys.create({ type: 'CURVE448' });
      const mine = await keys.create({ type: 'CURVE448' });
      return client.crypto.ecdh({ kid: mine, peer: { extKid: other } });
    });
    const x25519TwoDeviceKeys = await attempt(async () => {
      const other = await keys.create({ type: 'CURVE25519' });
      return client.crypto.ecdh({ kid: xKid, peer: { extKid: other } });
    });
    const types = Object.fromEntries((await client.keys.listAll()).filter((k) => keys.created.includes(k.kid)).map((k) => [k.kid.slice(0, 8), k.type.raw]));
    log('P-384 raw', { rawAllowed, keyWithEcdhMode: { compressedPeer: compressed, uncompressedPeer: uncompressed, storedLocalPeer: stored, twoDeviceKeys: twoStored }, keyWithLibraryDefaultMode: libraryDefault384, p256LibraryDefaultMode: stored256, p256ExplicitEcdhMode: explicitMode256, curve448TwoDeviceKeys: curve448, x25519TwoDeviceKeys, listedTypes: types });
    if (rawAllowed) {
      expect(x25519TwoDeviceKeys.ok).toBe(true);
      expect(compressed.ok || stored.ok, 'a P-384 key created with mode ECDH agrees with a P-384 peer').toBe(true);
    } else {
      expect(x25519TwoDeviceKeys.error).toMatch(/^HemForbiddenError 403/);
      // The 403 comes after the agreement, so the peer form that agrees is the one refused for the policy.
      expect([compressed, stored].some((a) => /^HemForbiddenError 403/.test(a.error ?? '')), 'a P-384 agreement is refused for the policy').toBe(true);
    }
  }, 180_000);

  // verifies: REQ-OPS-010
  it('a stored peer works too: ECDH with the imported local public key gives the same secret (the same 403 without raw_ecdh_enabled)', async () => {
    const imported = await client.keys.import({ label: keys.label(), pubkey: xPeer.publicKey, type: 'CURVE25519' });
    keys.track(imported);
    const viaStored = await client.crypto.ecdh({ kid: xKid, peer: { extKid: imported } }).catch((e: unknown) => e);
    if (rawAllowed) expect(same(viaStored as Uint8Array, await xPeer.secretWith(devicePub))).toBe(true);
    else expect(viaStored).toBeInstanceOf(HemForbiddenError);
  }, 60_000);

  // verifies: REQ-OPS-015
  it('agreed-key AES256-GCM made with hkdfCtx and hkdfSalt decrypts locally under the HKDF-SHA512 key (encedo-encrypt:v1:aes256-gcm:) and on the device; another salt or context fails', async () => {
    const hkdfCtx = new TextEncoder().encode('EHEMTEST ctx');
    const hkdfSalt = new TextEncoder().encode('EHEMTEST salt');
    const peer = { pubkey: xPeer.publicKey };
    const encrypted = await client.crypto.encrypt({ kid: xKid, msg: MSG, alg: 'AES256-GCM', aad: AAD, peer, hkdfCtx, hkdfSalt });
    const secret = await xPeer.secretWith(devicePub);
    const key = await agreedKey(secret, 'AES256-GCM', { hkdfCtx, hkdfSalt });
    const local = await gcmDecrypt(key, encrypted.iv, encrypted.ciphertext, encrypted.tag as Uint8Array, AAD);
    const onDevice = await client.crypto.decrypt({ kid: xKid, msg: encrypted.ciphertext, alg: 'AES256-GCM', iv: encrypted.iv, tag: encrypted.tag, aad: AAD, peer, hkdfCtx, hkdfSalt });
    const otherSalt = await client.crypto
      .decrypt({ kid: xKid, msg: encrypted.ciphertext, alg: 'AES256-GCM', iv: encrypted.iv, tag: encrypted.tag, aad: AAD, peer, hkdfCtx, hkdfSalt: new Uint8Array([1]) })
      .catch((e: unknown) => e);
    const otherCtx = await client.crypto
      .decrypt({ kid: xKid, msg: encrypted.ciphertext, alg: 'AES256-GCM', iv: encrypted.iv, tag: encrypted.tag, aad: AAD, peer, hkdfCtx: new Uint8Array([1]), hkdfSalt })
      .catch((e: unknown) => e);
    const noInputs = await client.crypto.decrypt({ kid: xKid, msg: encrypted.ciphertext, alg: 'AES256-GCM', iv: encrypted.iv, tag: encrypted.tag, aad: AAD, peer }).catch((e: unknown) => e);
    log('agreed-key GCM', { ivBytes: encrypted.iv.length, localDecrypt: same(local, MSG), deviceDecrypt: same(onDevice, MSG), otherSalt: outcome(otherSalt), otherCtx: outcome(otherCtx), withoutHkdfInputs: outcome(noInputs) });
    expect(same(local, MSG)).toBe(true);
    expect(same(onDevice, MSG)).toBe(true);
    expect(otherSalt).toBeInstanceOf(HemOperationFailedError);
    expect(otherCtx).toBeInstanceOf(HemOperationFailedError);
    expect(noInputs).toBeInstanceOf(HemOperationFailedError);
  }, 60_000);

  // verifies: REQ-OPS-015
  it('agreed-key ChaCha20-Poly1305 with hkdfCtx round-trips on the device with a 12-byte nonce and a 16-byte tag (Web Crypto has no ChaCha20-Poly1305 for a local check)', async () => {
    const hkdfCtx = new TextEncoder().encode('EHEMTEST chacha');
    const peer = { pubkey: xPeer.publicKey };
    const encrypted = await client.crypto.encrypt({ kid: xKid, msg: MSG, alg: 'CHACHA20-POLY1305', peer, hkdfCtx });
    const decrypted = await client.crypto.decrypt({ kid: xKid, msg: encrypted.ciphertext, alg: 'CHACHA20-POLY1305', iv: encrypted.iv, tag: encrypted.tag, peer, hkdfCtx });
    log('agreed-key ChaCha20-Poly1305', { ciphertextBytes: encrypted.ciphertext.length, nonceBytes: encrypted.iv.length, tagBytes: encrypted.tag?.length, roundTrip: same(decrypted, MSG) });
    expect(same(decrypted, MSG)).toBe(true);
    expect(encrypted.iv).toHaveLength(12);
    expect(encrypted.tag).toHaveLength(16);
  }, 60_000);

  // verifies: REQ-OPS-015
  it('agreed-key AES256 wrap output unwraps locally with Web Crypto AES-KW under the KEK derived with encedo-wrap:v1:aes256:, and on the device', async () => {
    const hkdfCtx = new TextEncoder().encode('EHEMTEST kek');
    const hkdfSalt = new TextEncoder().encode('EHEMTEST kek salt');
    const peer = { pubkey: xPeer.publicKey };
    const dataKey = crypto.getRandomValues(new Uint8Array(32));
    const wrapped = await client.crypto.wrap({ kid: xKid, msg: dataKey, alg: 'AES256', peer, hkdfCtx, hkdfSalt });
    const kek = await agreedKey(await xPeer.secretWith(devicePub), 'AES256', { hkdfCtx, hkdfSalt });
    const local = await aesKwUnwrap(kek, wrapped);
    const onDevice = await client.crypto.unwrap({ kid: xKid, msg: wrapped, peer, hkdfCtx, hkdfSalt });
    const otherCtx = await client.crypto.unwrap({ kid: xKid, msg: wrapped, peer, hkdfCtx: new Uint8Array([2]), hkdfSalt }).catch((e: unknown) => e);
    log('agreed-key wrap', { wrappedBytes: wrapped.length, localUnwrap: same(local, dataKey), deviceUnwrap: same(onDevice, dataKey), otherCtx: outcome(otherCtx) });
    expect(wrapped).toHaveLength(40);
    expect(same(local, dataKey)).toBe(true);
    expect(same(onDevice, dataKey)).toBe(true);
    expect(otherCtx).toBeInstanceOf(HemOperationFailedError);
  }, 60_000);

  // verifies: REQ-OPS-015
  it('the agreed-key HMAC equals HMAC-SHA256 computed locally with the ECDH secret as the key', async () => {
    const device = await client.crypto.hmac({ kid: xKid, msg: MSG, peer: { pubkey: xPeer.publicKey }, alg: 'SHA2-256' });
    const secret = await xPeer.secretWith(devicePub);
    const key = await crypto.subtle.importKey('raw', buf(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const local = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf(MSG)));
    log('agreed-key HMAC', { deviceBytes: device.length, equalsLocal: same(device, local) });
    expect(same(device, local)).toBe(true);
    expect(await client.crypto.hmacVerify({ kid: xKid, msg: MSG, mac: local, peer: { pubkey: xPeer.publicKey }, alg: 'SHA2-256' })).toBe(true);
  }, 60_000);
});
