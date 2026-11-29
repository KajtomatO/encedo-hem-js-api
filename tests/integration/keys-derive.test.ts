// Live: the firmware 1.3.x key derivation reproduced byte for byte off the device
// (OAS 5142-5162) with tests/support/derive-ref.ts — HKDF-SHA512, info
// `encedo-derive:v1:<target>`, the key id the first 16 bytes of SHA-1 of the key
// (OAS 4738-4740) — from an X25519 parent and a local peer, and from an HMAC
// parent with no peer; SHA1, CURVE25519 and SECP256R1 targets; the 406 of an
// unsuitable parent. On EHEMTEST keys only; findings go to the run log (prefix
// `[derive]`). Policy-independent: derive never returns a raw secret.
import { createECDH } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type HemClient, HemDeviceStateError, HemOperationFailedError } from '../../src/index.js';
import { deriveLocally, hmacSha256Local, kidOf } from '../support/derive-ref.js';
import { describeDevice, deviceClient } from '../support/integration-env.js';
import { TestKeys } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[derive] ${label}: ${JSON.stringify(value)}\n`);
}

const hex = (bytes: Uint8Array | undefined): string => (bytes === undefined ? '' : [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join(''));
const unhex = (text: string): Uint8Array => Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
/** PKCS #8 prefix of a raw X25519 private key (RFC 8410). */
const X25519_PKCS8_PREFIX = '302e020100300506032b656e04220420';
const MESSAGE = new TextEncoder().encode('EHEMTEST derive byte-exact');

/** A fresh local X25519 key pair: its raw public key and the ECDH secret with a device public key. */
async function localX25519(): Promise<{ pub: Uint8Array; agree: (peer: Uint8Array) => Promise<Uint8Array> }> {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits'])) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return {
    pub,
    agree: async (peer) => {
      const key = await crypto.subtle.importKey('raw', peer as BufferSource, { name: 'X25519' }, false, []);
      return new Uint8Array(await crypto.subtle.deriveBits({ name: 'X25519', public: key }, pair.privateKey, 256));
    },
  };
}

/** The X25519 public key of a raw private key (the derived CURVE25519 secret), through a JWK export. */
async function x25519PublicOf(secret: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('pkcs8', unhex(X25519_PKCS8_PREFIX + hex(secret)) as BufferSource, { name: 'X25519' }, true, ['deriveBits']);
  const jwk = await crypto.subtle.exportKey('jwk', key);
  return Uint8Array.from(atob((jwk.x ?? '').replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

describeDevice('key derive on firmware 1.3.x: reproducible off the device', () => {
  let client: HemClient;
  let keys: TestKeys;
  let parentKid: string;
  let local: Awaited<ReturnType<typeof localX25519>>;
  let z: Uint8Array;

  beforeAll(async () => {
    client = deviceClient();
    keys = new TestKeys(client);
    parentKid = await keys.create({ type: 'CURVE25519' });
    const parentPub = (await client.keys.get(parentKid)).pubkey;
    if (parentPub === undefined) throw new Error('the CURVE25519 parent has no public key in keys.get');
    local = await localX25519();
    z = await local.agree(parentPub);
    log('setup', { parent: parentKid, zBytes: z.length });
  }, 120_000);

  afterAll(async () => {
    await keys?.cleanup();
    log('cleanup', 'done');
  }, 120_000);

  /** Derive with a fresh label and remember the key for cleanup. */
  const derive = async (params: Omit<Parameters<HemClient['keys']['derive']>[0], 'label'>): Promise<string> => {
    const kid = await client.keys.derive({ ...params, label: keys.label() });
    keys.track(kid);
    return kid;
  };

  // verifies: REQ-KEY-009
  it('a SHA2-256 key from a CURVE25519 parent and a local X25519 peer, without and with a salt, is HKDF-SHA512(Z, salt, encedo-derive:v1:sha2-256): HMAC and key id match', async () => {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const plainKid = await derive({ kid: parentKid, type: 'SHA2-256', peer: { pubkey: local.pub } });
    const saltedKid = await derive({ kid: parentKid, type: 'SHA2-256', peer: { pubkey: local.pub }, hkdfSalt: salt });
    const plainKey = await deriveLocally(z, 'SHA2-256');
    const saltedKey = await deriveLocally(z, 'SHA2-256', salt);
    const plainMac = await client.crypto.hmac({ kid: plainKid, msg: MESSAGE });
    const saltedMac = await client.crypto.hmac({ kid: saltedKid, msg: MESSAGE });
    const entry = (await client.keys.listAll()).find((key) => key.kid === plainKid);
    log('SHA2-256 from X25519', { plainKid, expected: await kidOf(plainKey), saltedKid, type: entry?.type.raw, macMatches: hex(plainMac) === hex(await hmacSha256Local(plainKey, MESSAGE)) });
    expect(plainKid).toBe(await kidOf(plainKey));
    expect(saltedKid).toBe(await kidOf(saltedKey));
    expect(saltedKid).not.toBe(plainKid);
    expect(hex(plainMac)).toBe(hex(await hmacSha256Local(plainKey, MESSAGE)));
    expect(hex(saltedMac)).toBe(hex(await hmacSha256Local(saltedKey, MESSAGE)));
    // A derived key never carries ATT (OAS 5138).
    expect(entry?.type.raw).toBe('SHA2-256');
  }, 120_000);

  // verifies: REQ-KEY-009
  it('a SHA2-256 child of an HMAC SHA2-256 parent with no peer is HKDF-SHA512(parent secret, salt, …): HMAC and key id match', async () => {
    const parentKey = await deriveLocally(z, 'SHA2-256', Uint8Array.from([1, 2, 3]));
    const hmacParent = await derive({ kid: parentKid, type: 'SHA2-256', peer: { pubkey: local.pub }, hkdfSalt: Uint8Array.from([1, 2, 3]) });
    expect(hmacParent).toBe(await kidOf(parentKey));
    const tenant = new TextEncoder().encode('tenant-42');
    const childKid = await derive({ kid: hmacParent, type: 'SHA2-256', hkdfSalt: tenant });
    const childKey = await deriveLocally(parentKey, 'SHA2-256', tenant);
    const mac = await client.crypto.hmac({ kid: childKid, msg: MESSAGE });
    log('SHA2-256 child of an HMAC parent', { childKid, expected: await kidOf(childKey) });
    expect(childKid).toBe(await kidOf(childKey));
    expect(hex(mac)).toBe(hex(await hmacSha256Local(childKey, MESSAGE)));
  }, 120_000);

  // verifies: REQ-KEY-009
  it('SHA1, CURVE25519 and SECP256R1 targets are the documented HKDF output (SECP: reduced to a scalar), by key id and public key', async () => {
    const sha1Kid = await derive({ kid: parentKid, type: 'SHA1', peer: { pubkey: local.pub } });
    expect(sha1Kid).toBe(await kidOf(await deriveLocally(z, 'SHA1')));

    const xKid = await derive({ kid: parentKid, type: 'CURVE25519', peer: { pubkey: local.pub } });
    const xPub = await x25519PublicOf(await deriveLocally(z, 'CURVE25519'));
    const xDetails = await client.keys.get(xKid);
    expect(hex(xDetails.pubkey)).toBe(hex(xPub));
    expect(xKid).toBe(await kidOf(xPub));

    const pKid = await derive({ kid: parentKid, type: 'SECP256R1', peer: { pubkey: local.pub } });
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(await deriveLocally(z, 'SECP256R1'));
    const pPub = new Uint8Array(ecdh.getPublicKey(null, 'compressed'));
    const pDetails = await client.keys.get(pKid);
    const types = (await client.keys.listAll()).filter((key) => [sha1Kid, xKid, pKid].includes(key.kid)).map((key) => key.type.raw);
    log('SHA1, CURVE25519 and SECP256R1 targets', { types, x25519Matches: hex(xDetails.pubkey) === hex(xPub), p256Matches: hex(pDetails.pubkey) === hex(pPub) });
    expect(hex(pDetails.pubkey)).toBe(hex(pPub));
    expect(pKid).toBe(await kidOf(pPub));
    expect(pDetails.type?.raw).toBe('PKEY,ECDH,SECP256R1');
  }, 120_000);

  // verifies: REQ-KEY-009, REQ-API-002
  it('an HPKE-only parent, and a CURVE25519 parent with no peer, are 406 HemOperationFailedError', async () => {
    const hpke = await keys.create({ type: 'CURVE25519', mode: 'HPKE' });
    const hpkeError = await derive({ kid: hpke, type: 'AES256', peer: { pubkey: local.pub } }).catch((e: unknown) => e);
    const peerless = await derive({ kid: parentKid, type: 'AES256' }).catch((e: unknown) => e);
    log('unsuitable parents', { hpke: `${(hpkeError as Error).name} ${(hpkeError as HemOperationFailedError).status}`, peerless: `${(peerless as Error).name} ${(peerless as HemOperationFailedError).status}` });
    for (const error of [hpkeError, peerless]) {
      expect(error).toBeInstanceOf(HemOperationFailedError);
      expect((error as HemOperationFailedError).status).toBe(406);
      expect((error as HemOperationFailedError).message).toMatch(/unknown or unsuitable/);
    }
  }, 120_000);

  // verifies: REQ-KEY-009, REQ-API-002
  it('deriving the same key twice is 409 HemDeviceStateError', async () => {
    const salt = crypto.getRandomValues(new Uint8Array(8));
    await derive({ kid: parentKid, type: 'AES128', peer: { pubkey: local.pub }, hkdfSalt: salt });
    const again = await derive({ kid: parentKid, type: 'AES128', peer: { pubkey: local.pub }, hkdfSalt: salt }).catch((e: unknown) => e);
    log('derive the same AES128 key twice', { outcome: `${(again as Error).name} ${(again as HemDeviceStateError).status}` });
    expect(again).toBeInstanceOf(HemDeviceStateError);
    expect((again as HemDeviceStateError).status).toBe(409);
    expect((again as HemDeviceStateError).message).toMatch(/already stored/);
  }, 120_000);
});
