// The key derivation of `POST /api/keymgmt/derive` (firmware 1.3.x) computed off
// the device with Web Crypto alone, as OAS 5155-5162 documents it: HKDF-SHA512,
// salt = `hkdf_salt` (none when absent), info = `encedo-derive:v1:<target type in
// lower case>`, the output as is for X25519 / X448 / Ed25519 / Ed448 / HMAC /
// SHA1 / AES targets and, for SECP* targets, L + 8 bytes reduced to a scalar in
// [1, n-1] (FIPS 186-5 A.2.1). The key id is the first 16 bytes of SHA-1 of the
// secret (symmetric) or of the public key (OAS 4738-4740). Used by the unit test
// of the formula and by the live byte-exact derive tests. Runs in Node and in the
// browser.
// supports: REQ-KEY-009

/** Bytes of the HKDF output per non-SECP target type (OAS 5158-5161). */
const OUTPUT_BYTES: Readonly<Record<string, number>> = {
  CURVE25519: 32,
  CURVE448: 56,
  ED25519: 32,
  ED448: 57,
  'SHA2-256': 32,
  'SHA2-384': 48,
  'SHA2-512': 64,
  'SHA3-256': 32,
  'SHA3-384': 48,
  'SHA3-512': 64,
  SHA1: 20,
  AES128: 16,
  AES192: 24,
  AES256: 32,
};

/** Group orders of the SECP curves (SEC 2) and their scalar length L. */
const SECP_ORDERS: Readonly<Record<string, { n: bigint; bytes: number }>> = {
  SECP256R1: { n: 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n, bytes: 32 },
  SECP384R1: { n: 0xffffffffffffffffffffffffffffffffffffffffffffffffc7634d81f4372ddf581a0db248b0a77aecec196accc52973n, bytes: 48 },
  SECP521R1: {
    n: 0x01fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffa51868783bf2f966b7fcc0148f709a5d03bb5c9b8899c47aebb6fb71e91386409n,
    bytes: 66,
  },
  SECP256K1: { n: 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n, bytes: 32 },
};

/** The HKDF info of a derive target: `encedo-derive:v1:<type in lower case>`. */
export function deriveInfo(type: string): Uint8Array {
  return new TextEncoder().encode(`encedo-derive:v1:${type.toLowerCase()}`);
}

/** HKDF-SHA512 (RFC 5869) through Web Crypto; an absent or empty salt is no salt. */
export async function hkdfSha512(ikm: Uint8Array, salt: Uint8Array | undefined, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-512', salt: (salt ?? new Uint8Array(0)) as BufferSource, info: info as BufferSource }, key, bytes * 8);
  return new Uint8Array(bits);
}

const toBigInt = (bytes: Uint8Array): bigint => bytes.reduce((value, byte) => (value << 8n) | BigInt(byte), 0n);

function toBytes(value: bigint, length: number): Uint8Array {
  const out = new Uint8Array(length);
  for (let i = length - 1, v = value; i >= 0; i--, v >>= 8n) out[i] = Number(v & 0xffn);
  return out;
}

/**
 * The key a derive of `type` stores, from the input keying material (the ECDH
 * secret Z, or the secret of an HMAC parent): the secret itself, or for a SECP*
 * target the private scalar d = (c mod (n - 1)) + 1, big-endian, L bytes.
 */
export async function deriveLocally(ikm: Uint8Array, type: string, salt?: Uint8Array): Promise<Uint8Array> {
  const secp = SECP_ORDERS[type];
  if (secp !== undefined) {
    const c = toBigInt(await hkdfSha512(ikm, salt, deriveInfo(type), secp.bytes + 8));
    return toBytes((c % (secp.n - 1n)) + 1n, secp.bytes);
  }
  const bytes = OUTPUT_BYTES[type];
  if (bytes === undefined) throw new Error(`deriveLocally: ${type} is not a derive target`);
  return hkdfSha512(ikm, salt, deriveInfo(type), bytes);
}

/** A key id as the device computes it: the first 16 bytes of SHA-1, lower-case hex. */
export async function kidOf(material: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', material as BufferSource));
  return [...digest.subarray(0, 16)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** HMAC-SHA256 through Web Crypto. */
export async function hmacSha256Local(key: Uint8Array, message: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', key as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, message as BufferSource));
}
