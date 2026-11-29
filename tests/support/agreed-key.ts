// The working key of the ECDH-agreed modes of cipher and wrap (firmware 1.3.x)
// computed off the device with Web Crypto alone, as OAS 6008-6009 and 6313-6314
// document it: HKDF-SHA512 with the ECDH secret as IKM, `hkdf_salt` as salt (none
// when absent), info = a fixed label followed by `hkdf_ctx` —
// `encedo-encrypt:v1:<alg in lower case>:` for encrypt / decrypt,
// `encedo-wrap:v1:aes<bits>:` for wrap / unwrap — and the key size of `alg` as
// the output length. Used by the unit test against a fixture and by the live
// tests that decrypt and unwrap the device's output locally. Runs in Node and
// in the browser.
// supports: REQ-OPS-015
import { hkdfSha512 } from './derive-ref.js';

/** The HKDF inputs of an agreed-key operation, as the caller gives them. */
export interface HkdfInputs {
  readonly hkdfCtx?: Uint8Array | undefined;
  readonly hkdfSalt?: Uint8Array | undefined;
}

const KEY_BYTES: Readonly<Record<string, number>> = {
  'AES128-CBC': 16,
  'AES192-CBC': 24,
  'AES256-CBC': 32,
  'AES128-GCM': 16,
  'AES192-GCM': 24,
  'AES256-GCM': 32,
  'CHACHA20-POLY1305': 32,
  AES128: 16,
  AES192: 24,
  AES256: 32,
};

function concat(a: Uint8Array, b: Uint8Array | undefined): Uint8Array {
  const out = new Uint8Array(a.length + (b?.length ?? 0));
  out.set(a);
  if (b !== undefined) out.set(b, a.length);
  return out;
}

/** The fixed HKDF info label of a cipher algorithm or wrap KEK size. */
export function agreedKeyLabel(alg: string): string {
  return /^AES\d+$/.test(alg) ? `encedo-wrap:v1:${alg.toLowerCase()}:` : `encedo-encrypt:v1:${alg.toLowerCase()}:`;
}

/** The key the device derives for `alg` (a cipher algorithm, or a wrap KEK size) from the ECDH `secret`. */
export async function agreedKey(secret: Uint8Array, alg: string, { hkdfCtx, hkdfSalt }: HkdfInputs = {}): Promise<Uint8Array> {
  const bytes = KEY_BYTES[alg];
  if (bytes === undefined) throw new Error(`no agreed-key size for ${alg}`);
  return hkdfSha512(secret, hkdfSalt, concat(new TextEncoder().encode(agreedKeyLabel(alg)), hkdfCtx), bytes);
}

/** AES-GCM decryption with Web Crypto; the tag is appended to the ciphertext as Web Crypto wants it. */
export async function gcmDecrypt(key: Uint8Array, iv: Uint8Array, ciphertext: Uint8Array, tag: Uint8Array, aad?: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', key as BufferSource, 'AES-GCM', false, ['decrypt']);
  const params: AesGcmParams = { name: 'AES-GCM', iv: iv as BufferSource, tagLength: 128 };
  if (aad !== undefined) params.additionalData = aad as BufferSource;
  return new Uint8Array(await crypto.subtle.decrypt(params, k, concat(ciphertext, tag) as BufferSource));
}

/** RFC 3394 unwrap with Web Crypto AES-KW, returning the raw key bytes. */
export async function aesKwUnwrap(kek: Uint8Array, wrapped: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', kek as BufferSource, 'AES-KW', false, ['unwrapKey']);
  // HMAC accepts raw keys of any length and is extractable, so the unwrapped bytes can be read back.
  const unwrapped = await crypto.subtle.unwrapKey('raw', wrapped as BufferSource, k, 'AES-KW', { name: 'HMAC', hash: 'SHA-256' }, true, ['sign']);
  return new Uint8Array(await crypto.subtle.exportKey('raw', unwrapped));
}
