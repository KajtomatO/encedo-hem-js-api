// A test-only RFC 9180 reference on Web Crypto: HPKE Base mode, single shot, with
// DHKEM(X25519, HKDF-SHA256) and the HKDF-SHA256/384/512 KDFs and AES-128/256-GCM
// AEADs, and the secret export of an export-only context. It checks that what
// the device seals opens elsewhere and the other way round, and the HPKE proof
// of possession of the attestation token; it is never part of the library
// (REQ-BUILD-002). Proven against RFC 9180 Appendix A.1 in
// tests/unit/hpke-ref.node.test.ts.
// supports: REQ-OPS-023, REQ-OPS-024, REQ-SYS-037

const subtle = globalThis.crypto.subtle;
const text = (s: string): Uint8Array => new TextEncoder().encode(s);

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const i2osp = (value: number, length: number): Uint8Array => {
  const out = new Uint8Array(length);
  for (let i = length - 1, v = value; i >= 0; i -= 1, v = Math.floor(v / 256)) out[i] = v & 0xff;
  return out;
};

const b64url = (data: Uint8Array): string => btoa(String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** The KDFs the reference knows: the Web Crypto hash and its output length Nh. */
const KDFS = { 'HKDF-SHA256': { id: 1, hash: 'SHA-256', nh: 32 }, 'HKDF-SHA384': { id: 2, hash: 'SHA-384', nh: 48 }, 'HKDF-SHA512': { id: 3, hash: 'SHA-512', nh: 64 } } as const;
/** The AEADs the reference knows: key length Nk; the nonce Nn is 12 bytes, the tag 16. */
const AEADS = { 'AES128-GCM': { id: 1, nk: 16 }, 'AES256-GCM': { id: 2, nk: 32 } } as const;

export type RefKdf = keyof typeof KDFS;
export type RefAead = keyof typeof AEADS;

const KEM_ID = 0x0020;
const KEM_SUITE = concat(text('KEM'), i2osp(KEM_ID, 2));

async function hmac(hash: string, key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await subtle.importKey('raw', key as BufferSource, { name: 'HMAC', hash }, false, ['sign']);
  return new Uint8Array(await subtle.sign('HMAC', k, data as BufferSource));
}

/** RFC 5869 Extract; an empty salt is Nh zero bytes (the same HMAC key). */
async function extract(hash: string, nh: number, salt: Uint8Array, ikm: Uint8Array): Promise<Uint8Array> {
  return hmac(hash, salt.length === 0 ? new Uint8Array(nh) : salt, ikm);
}

/** RFC 5869 Expand. */
async function expand(hash: string, prk: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const out: Uint8Array[] = [];
  let t: Uint8Array = new Uint8Array(0);
  for (let i = 1, have = 0; have < length; i += 1) {
    t = await hmac(hash, prk, concat(t, info, Uint8Array.from([i])));
    out.push(t);
    have += t.length;
  }
  return concat(...out).slice(0, length);
}

/** LabeledExtract and LabeledExpand of RFC 9180 §4, for one suite id. */
function labeled(hash: string, nh: number, suiteId: Uint8Array) {
  return {
    extract: (salt: Uint8Array, label: string, ikm: Uint8Array) => extract(hash, nh, salt, concat(text('HPKE-v1'), suiteId, text(label), ikm)),
    expand: (prk: Uint8Array, label: string, info: Uint8Array, length: number) => expand(hash, prk, concat(i2osp(length, 2), text('HPKE-v1'), suiteId, text(label), info), length),
  };
}

const kemKdf = labeled('SHA-256', 32, KEM_SUITE);

/** DHKEM ExtractAndExpand (RFC 9180 §4.1): the 32-byte shared secret. */
async function extractAndExpand(dh: Uint8Array, kemContext: Uint8Array): Promise<Uint8Array> {
  const prk = await kemKdf.extract(new Uint8Array(0), 'eae_prk', dh);
  return kemKdf.expand(prk, 'shared_secret', kemContext, 32);
}

const importPublic = (raw: Uint8Array): Promise<CryptoKey> => subtle.importKey('raw', raw as BufferSource, { name: 'X25519' }, true, []);

/** An X25519 private key from its 32 raw bytes and its public key (JWK import; Web Crypto takes no raw private key). */
export function importX25519Private(sk: Uint8Array, pk: Uint8Array): Promise<CryptoKey> {
  return subtle.importKey('jwk', { kty: 'OKP', crv: 'X25519', d: b64url(sk), x: b64url(pk) }, { name: 'X25519' }, true, ['deriveBits']);
}

async function dh(priv: CryptoKey, pub: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await subtle.deriveBits({ name: 'X25519', public: await importPublic(pub) }, priv, 256));
}

/** A fresh X25519 key pair: the private key and the 32-byte public key. */
export async function generateX25519(): Promise<{ privateKey: CryptoKey; publicKey: Uint8Array }> {
  const pair = (await subtle.generateKey({ name: 'X25519' }, true, ['deriveBits'])) as CryptoKeyPair;
  return { privateKey: pair.privateKey, publicKey: new Uint8Array(await subtle.exportKey('raw', pair.publicKey)) };
}

/** The Base-mode key schedule (RFC 9180 §5.1): key and base nonce. */
async function keySchedule(sharedSecret: Uint8Array, info: Uint8Array, kdf: RefKdf, aead: RefAead): Promise<{ key: Uint8Array; nonce: Uint8Array }> {
  const { hash, nh, id } = KDFS[kdf];
  const suiteId = concat(text('HPKE'), i2osp(KEM_ID, 2), i2osp(id, 2), i2osp(AEADS[aead].id, 2));
  const l = labeled(hash, nh, suiteId);
  const empty = new Uint8Array(0);
  const context = concat(Uint8Array.from([0]), await l.extract(empty, 'psk_id_hash', empty), await l.extract(empty, 'info_hash', info));
  const secret = await l.extract(sharedSecret, 'secret', empty);
  return { key: await l.expand(secret, 'key', context, AEADS[aead].nk), nonce: await l.expand(secret, 'base_nonce', context, 12) };
}

async function aesGcm(op: 'encrypt' | 'decrypt', key: Uint8Array, nonce: Uint8Array, aad: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await subtle.importKey('raw', key as BufferSource, { name: 'AES-GCM' }, false, [op]);
  const params = { name: 'AES-GCM', iv: nonce as BufferSource, additionalData: aad as BufferSource, tagLength: 128 };
  return new Uint8Array(op === 'encrypt' ? await subtle.encrypt(params, k, data as BufferSource) : await subtle.decrypt(params, k, data as BufferSource));
}

export interface RefSuite {
  kdf?: RefKdf;
  aead?: RefAead;
  info?: Uint8Array;
  aad?: Uint8Array;
}

/**
 * SetupBaseS + Seal at sequence 0 to the X25519 public key `pkR`. With
 * `ephemeral` the encapsulation is deterministic (for the RFC vectors).
 */
export async function sealX25519(pkR: Uint8Array, msg: Uint8Array, suite: RefSuite = {}, ephemeral?: { privateKey: CryptoKey; publicKey: Uint8Array }): Promise<{ enc: Uint8Array; ct: Uint8Array; sharedSecret: Uint8Array }> {
  const e = ephemeral ?? (await generateX25519());
  const enc = e.publicKey;
  const sharedSecret = await extractAndExpand(await dh(e.privateKey, pkR), concat(enc, pkR));
  const { key, nonce } = await keySchedule(sharedSecret, suite.info ?? new Uint8Array(0), suite.kdf ?? 'HKDF-SHA256', suite.aead ?? 'AES128-GCM');
  return { enc, ct: await aesGcm('encrypt', key, nonce, suite.aad ?? new Uint8Array(0), msg), sharedSecret };
}

/** SetupBaseR + Open at sequence 0 with the X25519 key pair (`skR`, `pkR`); throws when the message does not authenticate. */
export async function openX25519(skR: CryptoKey, pkR: Uint8Array, enc: Uint8Array, ct: Uint8Array, suite: RefSuite = {}): Promise<Uint8Array> {
  const sharedSecret = await extractAndExpand(await dh(skR, enc), concat(enc, pkR));
  const { key, nonce } = await keySchedule(sharedSecret, suite.info ?? new Uint8Array(0), suite.kdf ?? 'HKDF-SHA256', suite.aead ?? 'AES128-GCM');
  return aesGcm('decrypt', key, nonce, suite.aad ?? new Uint8Array(0), ct);
}

/** The AEAD id of an export-only HPKE context (RFC 9180 §7.3). */
export const EXPORT_ONLY_AEAD_ID = 0xffff;

/**
 * SetupBaseS to the X25519 public key `pkR` with `info`, then
 * `Export(exporterContext, length)` (RFC 9180 §5.1, §5.3): `exporter_secret =
 * LabeledExpand(secret, "exp", key_schedule_context, Nh)`, the export
 * `LabeledExpand(exporter_secret, "sec", exporter_context, L)`. The AEAD id
 * defaults to the export-only 0xFFFF; with `ephemeral` the encapsulation is
 * deterministic (for the RFC vectors).
 */
export async function exportX25519(
  pkR: Uint8Array,
  info: Uint8Array,
  exporterContext: Uint8Array,
  length: number,
  { kdf = 'HKDF-SHA256', aeadId = EXPORT_ONLY_AEAD_ID, ephemeral }: { kdf?: RefKdf; aeadId?: number; ephemeral?: { privateKey: CryptoKey; publicKey: Uint8Array } } = {},
): Promise<{ enc: Uint8Array; exported: Uint8Array }> {
  const e = ephemeral ?? (await generateX25519());
  const sharedSecret = await extractAndExpand(await dh(e.privateKey, pkR), concat(e.publicKey, pkR));
  const { hash, nh, id } = KDFS[kdf];
  const l = labeled(hash, nh, concat(text('HPKE'), i2osp(KEM_ID, 2), i2osp(id, 2), i2osp(aeadId, 2)));
  const empty = new Uint8Array(0);
  const context = concat(Uint8Array.from([0]), await l.extract(empty, 'psk_id_hash', empty), await l.extract(empty, 'info_hash', info));
  const secret = await l.extract(sharedSecret, 'secret', empty);
  const exporterSecret = await l.expand(secret, 'exp', context, nh);
  return { enc: e.publicKey, exported: await l.expand(exporterSecret, 'sec', exporterContext, length) };
}
