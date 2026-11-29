// The derive formula of firmware 1.3.x (OAS 5142-5162) is reproducible off the
// device: tests/support/derive-ref.ts (Web Crypto HKDF-SHA512) against vectors
// computed independently on 2026-11-29 with Python's hmac / hashlib (RFC 5869
// written out), from the RFC 7748 §6.1 X25519 test keys. The same helper checks
// the device byte for byte in tests/integration/keys-derive.test.ts.
import { describe, expect, it } from 'vitest';
import { DERIVABLE_KEY_TYPES } from '../../src/index.js';
import { deriveInfo, deriveLocally, hkdfSha512, hmacSha256Local, kidOf } from '../support/derive-ref.js';

const hex = (bytes: Uint8Array): string => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const unhex = (text: string): Uint8Array => Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

/** RFC 7748 §6.1: Alice's private key, Bob's public key and their shared secret. */
const ALICE_PRIVATE = '77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a';
const BOB_PUBLIC = 'de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f';
const SHARED_Z = '4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742';
/** PKCS #8 prefix of a raw X25519 private key (RFC 8410). */
const X25519_PKCS8_PREFIX = '302e020100300506032b656e04220420';

/** The ECDH secret Z of the RFC keys, through Web Crypto (what the device computes for an X25519 parent and peer). */
async function rfcSharedSecret(): Promise<Uint8Array> {
  const privateKey = await crypto.subtle.importKey('pkcs8', unhex(X25519_PKCS8_PREFIX + ALICE_PRIVATE) as BufferSource, { name: 'X25519' }, false, ['deriveBits']);
  const publicKey = await crypto.subtle.importKey('raw', unhex(BOB_PUBLIC) as BufferSource, { name: 'X25519' }, false, []);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'X25519', public: publicKey }, privateKey, 256));
}

const SALT = Uint8Array.from({ length: 16 }, (_, i) => i);
const TENANT = new TextEncoder().encode('tenant-42');

describe('keys.derive: the documented KDF reproduced off the device', () => {
  // verifies: REQ-KEY-009
  it('uses the info string encedo-derive:v1:<target in lower case> for each of the 18 targets', () => {
    expect(new TextDecoder().decode(deriveInfo('SHA2-256'))).toBe('encedo-derive:v1:sha2-256');
    expect(new TextDecoder().decode(deriveInfo('SECP256R1'))).toBe('encedo-derive:v1:secp256r1');
    for (const type of DERIVABLE_KEY_TYPES) expect(new TextDecoder().decode(deriveInfo(type))).toBe(`encedo-derive:v1:${type.toLowerCase()}`);
  });

  // verifies: REQ-KEY-009
  it('reproduces a SHA2-256 key from an X25519 parent and peer, without and with a salt, with its key id', async () => {
    const z = await rfcSharedSecret();
    expect(hex(z)).toBe(SHARED_Z);
    const plain = await deriveLocally(z, 'SHA2-256');
    const salted = await deriveLocally(z, 'SHA2-256', SALT);
    expect(hex(plain)).toBe('41cdfe94bd99469607923361a03914cd9294610bf90281131b362b0aa2285e69');
    expect(await kidOf(plain)).toBe('b64de92775f2a85e3ca11a0fe86af0fe');
    expect(hex(salted)).toBe('44ba4e1347379e1c9a39ae8d8e7ca3b1d395e63145d9a1b76d4a04cdb2ff6ce1');
    expect(await kidOf(salted)).toBe('2dd63ebb87b24c4294673233bc04c780');
    // The device's HMAC under the derived key is a local HMAC-SHA256 under it.
    const mac = await hmacSha256Local(plain, new TextEncoder().encode('EHEMTEST message'));
    expect(hex(mac)).toBe('082e11b894bc3824b1436344ecc899312909d7f25858d07d098c74ad6526a378');
  });

  // verifies: REQ-KEY-009
  it('reproduces a child of an HMAC SHA2-256 parent (no peer: the parent secret is the IKM), salted and unsalted', async () => {
    const parent = await deriveLocally(await rfcSharedSecret(), 'SHA2-256');
    const child = await deriveLocally(parent, 'SHA2-256', TENANT);
    expect(hex(child)).toBe('354e319ace010991a8e8cabf1e4acbd7ac3a796be42ff882fedf259575910781');
    expect(await kidOf(child)).toBe('6dc416fa4fbabff8a9628b40bdf9da91');
    const aes = await deriveLocally(parent, 'AES256');
    expect(hex(aes)).toBe('dc1cf056253b0f68658e5d7d47bba6c8450451702b1d8dcecf1414edac976d23');
    expect(await kidOf(aes)).toBe('c24e075b3a38fef937b8d692710a0416');
  });

  // verifies: REQ-KEY-009
  it('reproduces a SHA1 target (a 20-byte seed) and reduces a SECP256R1 target to a scalar', async () => {
    const z = await rfcSharedSecret();
    const seed = await deriveLocally(z, 'SHA1');
    expect(hex(seed)).toBe('64c7038e495f18fe4561702d92cc9a5da9e2447a');
    expect(await kidOf(seed)).toBe('05c924d450dbddc4e83c21a568109ffa');
    // L + 8 = 40 bytes of HKDF output, d = (c mod (n - 1)) + 1 (FIPS 186-5 A.2.1).
    const okm = await hkdfSha512(z, undefined, deriveInfo('SECP256R1'), 40);
    expect(hex(okm)).toBe('d5cc1e8fc6d06891c5f45f7f41d60c4dd80c9562d02073edfd712caf0c94b087a5b77fda92958d67');
    expect(hex(await deriveLocally(z, 'SECP256R1'))).toBe('8cc4c80fa539852d1015e6c3677790dc8f3c8516c2c2e3c7fe54f57844608e18');
  });

  // verifies: REQ-KEY-009
  it('gives each derivable type its documented length', async () => {
    const z = await rfcSharedSecret();
    const lengths: Record<string, number> = {};
    for (const type of DERIVABLE_KEY_TYPES) lengths[type] = (await deriveLocally(z, type)).length;
    expect(lengths).toEqual({
      SECP256R1: 32, SECP384R1: 48, SECP521R1: 66, SECP256K1: 32,
      CURVE25519: 32, CURVE448: 56, ED25519: 32, ED448: 57,
      'SHA2-256': 32, 'SHA2-384': 48, 'SHA2-512': 64, 'SHA3-256': 32, 'SHA3-384': 48, 'SHA3-512': 64,
      SHA1: 20, AES128: 16, AES192: 24, AES256: 32,
    });
  });
});
