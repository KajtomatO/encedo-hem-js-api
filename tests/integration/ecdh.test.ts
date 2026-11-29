// Live: ECDH against a locally generated peer, ECDH followed by HKDF on the device,
// and the ECDH-agreed key mode of encrypt/decrypt, wrap/unwrap (HKDF-SHA512 with
// hkdf_ctx / hkdf_salt, reproduced locally with Web Crypto) and HMAC, on EHEMTEST keys
// only. Findings go to the run log (prefix `[ecdh]`). The raw secret (no `alg`) is
// returned only with the device policy `raw_ecdh_enabled` or a key flag `ECDH_RAW`,
// otherwise 403 after the agreement (OAS 474-477, 6590-6598): the raw tests with a
// key of mode `ECDH` read the module's policy and assert that branch (REQ-TEST-014);
// both legs of the local live run cover both. Keys of mode `ECDH_RAW`, digests and
// HKDF outputs do not depend on the policy and are asserted on both legs alike.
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

/** A local NIST-curve peer: its public key in compressed X9.63 form (as the device takes SECP keys), and the secret with a device public key. */
async function localNist(namedCurve: 'P-384' | 'P-521', bytes: number): Promise<LocalPeer> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve }, false, ['deriveBits'])) as CryptoKeyPair;
  const uncompressed = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)); // 0x04 || x || y
  const yIsOdd = ((uncompressed[uncompressed.length - 1] as number) & 1) === 1;
  return {
    publicKey: Uint8Array.from([yIsOdd ? 3 : 2, ...uncompressed.slice(1, 1 + bytes)]),
    secretWith: async (devicePublicKey) => {
      // The device reports SECP public keys compressed; Node's Web Crypto imports that form.
      const peer = await crypto.subtle.importKey('raw', buf(devicePublicKey), { name: 'ECDH', namedCurve }, false, []);
      return new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, pair.privateKey, bytes * 8));
    },
  };
}

/** RFC 5869 HKDF with Web Crypto: the local counterpart of one device derivation. */
async function localHkdf(hash: 'SHA-256' | 'SHA-384' | 'SHA-512', secret: Uint8Array, { salt, info, length }: { salt?: Uint8Array; info?: Uint8Array; length: number }): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', buf(secret), 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash, salt: buf(salt ?? new Uint8Array()), info: buf(info ?? new Uint8Array()) }, key, length * 8));
}

describeDevice('ECDH and the agreed-key mode on the device', () => {
  let client: HemClient;
  let keys: TestKeys;
  let xKid: string;
  let xPeer: LocalPeer;
  let devicePub: Uint8Array;
  let rawAllowed: boolean;

  beforeAll(async () => {
    rawAllowed = (await readDevicePolicy()).includes('raw_ecdh_enabled');
    log('device policy', { rawAllowed });
    client = deviceClient();
    keys = new TestKeys(client);
    xKid = await keys.create({ type: 'CURVE25519' });
    xPeer = await localX25519();
    devicePub = (await client.keys.get(xKid)).pubkey as Uint8Array;
    expect(devicePub).toHaveLength(32);
  }, 120_000);

  afterAll(async () => {
    await keys?.cleanup();
    log('cleanup', 'done');
  }, 120_000);

  // verifies: REQ-OPS-010, REQ-TEST-014
  it('raw ECDH with a mode-ECDH X25519 key: the local Web Crypto secret with raw_ecdh_enabled, else 403 naming the policy and ECDH_RAW; the SHA2-384 digest is the local digest on either policy', async () => {
    const local = await xPeer.secretWith(devicePub);
    const device = await client.crypto.ecdh({ kid: xKid, peer: { pubkey: xPeer.publicKey } }).catch((e: unknown) => e);
    if (rawAllowed) {
      log('X25519 mode ECDH raw with the policy', { deviceBytes: (device as Uint8Array).length, localBytes: local.length, equal: same(device as Uint8Array, local) });
      expect(same(device as Uint8Array, local)).toBe(true);
    } else {
      log('X25519 mode ECDH raw without the policy', { outcome: outcome(device), namesPolicy: /raw_ecdh_enabled/.test(String((device as Error).message)), namesEcdhRaw: /ECDH_RAW/.test(String((device as Error).message)) });
      expect(device).toBeInstanceOf(HemForbiddenError);
      expect((device as HemForbiddenError).status).toBe(403);
      expect((device as Error).message).toMatch(/raw_ecdh_enabled/);
      expect((device as Error).message).toMatch(/ECDH_RAW/);
    }
    const digest = await client.crypto.ecdh({ kid: xKid, peer: { pubkey: xPeer.publicKey }, alg: 'SHA2-384' });
    const localDigest = new Uint8Array(await crypto.subtle.digest('SHA-384', buf(local)));
    log('X25519 SHA2-384', { deviceBytes: digest.length, equalsLocalDigestOfSecret: same(digest, localDigest) });
    expect(digest).toHaveLength(48);
    expect(same(digest, localDigest)).toBe(true);
  }, 60_000);

  // verifies: REQ-OPS-010, REQ-TEST-014
  it('a stored peer works too: ECDH with the imported local public key gives the same secret (the same 403 without raw_ecdh_enabled)', async () => {
    const imported = await client.keys.import({ label: keys.label(), pubkey: xPeer.publicKey, type: 'CURVE25519' });
    keys.track(imported);
    const viaStored = await client.crypto.ecdh({ kid: xKid, peer: { extKid: imported } }).catch((e: unknown) => e);
    log('X25519 mode ECDH raw, stored peer', { rawAllowed, outcome: viaStored instanceof Uint8Array ? `${viaStored.length} bytes` : outcome(viaStored) });
    if (rawAllowed) expect(same(viaStored as Uint8Array, await xPeer.secretWith(devicePub))).toBe(true);
    else expect(viaStored).toBeInstanceOf(HemForbiddenError);
  }, 60_000);

  // verifies: REQ-OPS-010
  it('an ECDH_RAW X25519 key returns its raw secret on either policy: equal to the local Web Crypto secret (32 bytes), also through the peer imported as a stored key', async () => {
    const rawKid = await keys.create({ type: 'CURVE25519', mode: 'ECDH_RAW' });
    const rawPub = (await client.keys.get(rawKid)).pubkey as Uint8Array;
    const peer = await localX25519();
    const local = await peer.secretWith(rawPub);
    const viaPubkey = await client.crypto.ecdh({ kid: rawKid, peer: { pubkey: peer.publicKey } });
    const imported = await client.keys.import({ label: keys.label(), pubkey: peer.publicKey, type: 'CURVE25519' });
    keys.track(imported);
    const viaStored = await client.crypto.ecdh({ kid: rawKid, peer: { extKid: imported } });
    log('X25519 mode ECDH_RAW raw', { rawAllowed, bytes: viaPubkey.length, equalsLocal: same(viaPubkey, local), storedPeerEqualsLocal: same(viaStored, local) });
    expect(viaPubkey).toHaveLength(32);
    expect(same(viaPubkey, local)).toBe(true);
    expect(same(viaStored, local)).toBe(true);
  }, 60_000);

  // verifies: REQ-OPS-010, REQ-TEST-014
  it('ECDH_RAW P-384 and P-521 keys return the full-length secret (48 and 66 bytes) equal to the local Web Crypto one; a mode-ECDH P-384 key follows the policy', async () => {
    const results: Record<string, unknown> = {};
    for (const [type, curve, bytes] of [
      ['SECP384R1', 'P-384', 48],
      ['SECP521R1', 'P-521', 66],
    ] as const) {
      const kid = await keys.create({ type, mode: 'ECDH_RAW' });
      const pub = (await client.keys.get(kid)).pubkey as Uint8Array;
      const peer = await localNist(curve, bytes);
      const local = await peer.secretWith(pub);
      const device = await client.crypto.ecdh({ kid, peer: { pubkey: peer.publicKey } });
      results[type] = { devicePubkeyBytes: pub.length, peerBytes: peer.publicKey.length, deviceBytes: device.length, equalsLocal: same(device, local) };
      expect(device).toHaveLength(bytes);
      expect(same(device, local)).toBe(true);
    }
    const ecdhKid = await keys.create({ type: 'SECP384R1', mode: 'ECDH' });
    const peer = await localNist('P-384', 48);
    const local = await peer.secretWith((await client.keys.get(ecdhKid)).pubkey as Uint8Array);
    const raw = await client.crypto.ecdh({ kid: ecdhKid, peer: { pubkey: peer.publicKey } }).catch((e: unknown) => e);
    results['SECP384R1 mode ECDH'] = { rawAllowed, outcome: raw instanceof Uint8Array ? `${raw.length} bytes, equal ${same(raw, local)}` : outcome(raw) };
    log('NIST raw secrets', results);
    if (rawAllowed) expect(same(raw as Uint8Array, local)).toBe(true);
    else expect(raw).toBeInstanceOf(HemForbiddenError);
  }, 180_000);

  // verifies: REQ-OPS-016
  it('ecdhHkdf with a mode-ECDH X25519 key: three HKDF-SHA2-256 derivations (salt and info, 16 bytes, defaults) equal Web Crypto HKDF over the local secret, with no 403 on either policy', async () => {
    const salt = new TextEncoder().encode('EHEMTEST hkdf salt');
    const info = new TextEncoder().encode('EHEMTEST hkdf info');
    const derivations = [{ salt, info }, { length: 16 }, {}];
    const outputs = await client.crypto.ecdhHkdf({ kid: xKid, peer: { pubkey: xPeer.publicKey }, alg: 'HKDF-SHA2-256', derivations });
    const secret = await xPeer.secretWith(devicePub);
    const expected = [await localHkdf('SHA-256', secret, { salt, info, length: 32 }), await localHkdf('SHA-256', secret, { length: 16 }), await localHkdf('SHA-256', secret, { length: 32 })];
    // HKDF-SHA2-512 through a stored peer (a fresh local key: the import of xPeer's is another test's), one derivation of the largest length.
    const other = await localX25519();
    const imported = await client.keys.import({ label: keys.label(), pubkey: other.publicKey, type: 'CURVE25519' });
    keys.track(imported);
    const [long] = await client.crypto.ecdhHkdf({ kid: xKid, peer: { extKid: imported }, alg: 'HKDF-SHA2-512', derivations: [{ info, length: 128 }] });
    const localLong = await localHkdf('SHA-512', await other.secretWith(devicePub), { info, length: 128 });
    log('ecdhHkdf', { rawAllowed, lengths: outputs.map((o) => o.length), equalLocal: outputs.map((o, i) => same(o, expected[i] as Uint8Array)), sha512StoredPeer: { bytes: long?.length, equalsLocal: same(long as Uint8Array, localLong) } });
    expect(outputs.map((o) => o.length)).toEqual([32, 16, 32]);
    outputs.forEach((output, i) => expect(same(output, expected[i] as Uint8Array), `derivation ${i}`).toBe(true));
    expect(same(long as Uint8Array, localLong)).toBe(true);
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
