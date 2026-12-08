/**
 * Cryptographic operations with stored keys: HMAC, AES key wrap and unwrap
 * (M1); HMAC verify, ECDSA/EdDSA sign and verify, AES encrypt and decrypt,
 * ECDH, the ECDH-agreed key mode of the symmetric operations, ML-KEM
 * encapsulation and decapsulation, ML-DSA sign and verify (M2);
 * ChaCha20-Poly1305, the HKDF-SHA512 agreed-key derivation, ECDH
 * followed by HKDF on the device, random bytes, KDF output, HOTP / TOTP
 * codes, the ML-DSA modes, X-Wing encapsulation and decapsulation, and
 * HPKE seal and open, of firmware 1.3.1 (M4). Every operation needs an
 * `https:` device URL and, except random bytes (any valid token, none on a
 * device that is not initialised) and an HPKE seal to a public key (any
 * valid token), uses the exact per-key scope `keymgmt:use:<kid>`; X-Wing
 * and HPKE with an X-Wing pair need the scopes of both keys in one token.
 *
 * @packageDocumentation
 */
import { base64ToBytes, bytesToBase64 } from '../codec/base64.js';
import { MAX_CIPHERTEXT_BYTES, MAX_JSON_BODY_BYTES, validateKid, validateMessage, validateOptionalBytes } from '../codec/validate.js';
import {
  HemBadRequestError,
  HemDeviceStateError,
  HemForbiddenError,
  HemNotFoundError,
  HemOperationFailedError,
  HemProtocolError,
  HemValidationError,
  copyError,
} from '../errors.js';
import type { CallOptions } from '../transport/transport.js';
import { ANY_TOKEN, type BindingContext, type OperationSpec, type ResponseObject, invoke, readBase64, readInteger, readString } from './core.js';
import {
  HPKE_KEM_PARAMETERS,
  HPKE_OPEN_403,
  HPKE_OPEN_406,
  HPKE_OPERATIONS,
  HPKE_SEAL_KEY_403,
  HPKE_SEAL_PUBKEY_403,
  HPKE_TAG_BYTES,
  type HpkeOpenParams,
  type HpkeOpened,
  type HpkeSealParams,
  type HpkeSealed,
  CRYPTO_HPKE_SEAL_PUBKEY,
  hpkeOpenRequest,
  hpkeSealRequest,
  readHpkeBytes,
  readHpkeSuite,
} from './hpke.js';
import { type KeyPeer, MAX_PEER_PUBKEY_BYTES, peerFields } from './peer.js';
import { invokeVerify } from './verify.js';

export const CRYPTO_HMAC: OperationSpec = {
  name: 'crypto.hmac',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/hmac/hash',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: ['mac'],
};

export const CRYPTO_WRAP: OperationSpec = {
  name: 'crypto.wrap',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/cipher/wrap',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: ['wrapped'],
};

export const CRYPTO_UNWRAP: OperationSpec = {
  name: 'crypto.unwrap',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/cipher/unwrap',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: ['unwrapped'],
  // The reply is the unwrapped key material (REQ-API-009): errors never carry the body.
  sensitive: true,
};

export const CRYPTO_HMAC_VERIFY: OperationSpec = {
  name: 'crypto.hmacVerify',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/hmac/verify',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  // The verdict is the required boolean `verified` of a 200 reply, never an empty body (REQ-OPS-004).
  required: ['verified'],
};

export const CRYPTO_SIGN: OperationSpec = {
  name: 'crypto.sign',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/exdsa/sign',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: ['sign'],
};

export const CRYPTO_VERIFY: OperationSpec = {
  name: 'crypto.verify',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/exdsa/verify',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  // The verdict is the required boolean `verified` of a 200 reply, never an empty body (REQ-OPS-004).
  required: ['verified'],
};

export const CRYPTO_ENCRYPT: OperationSpec = {
  name: 'crypto.encrypt',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/cipher/encrypt',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: ['ciphertext'],
};

export const CRYPTO_DECRYPT: OperationSpec = {
  name: 'crypto.decrypt',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/cipher/decrypt',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: ['plaintext'],
  // The reply is the plaintext (REQ-API-009): errors never carry the body.
  sensitive: true,
};

export const CRYPTO_ECDH: OperationSpec = {
  name: 'crypto.ecdh',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/ecdh',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: ['ecdh'],
  // The reply is the shared secret or its digest (REQ-API-009): errors never carry the body.
  sensitive: true,
};

/** `POST /api/crypto/ecdh` with an `HKDF-SHA2-*` `alg` and `hkdf_args`: the reply is `hkdf`, never `ecdh` (OAS 12348-12362). */
export const CRYPTO_ECDH_HKDF: OperationSpec = {
  name: 'crypto.ecdhHkdf',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/ecdh',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: ['hkdf'],
  // The reply is the HKDF outputs, secret key material (REQ-API-009): errors never carry the body.
  sensitive: true,
};

export const CRYPTO_MLKEM_ENCAPS: OperationSpec = {
  name: 'crypto.mlkemEncaps',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/pqc/mlkem/encaps',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: ['alg', 'ss', 'ct'],
  // The reply carries the shared secret (REQ-API-009): errors never carry the body.
  sensitive: true,
};

export const CRYPTO_MLKEM_DECAPS: OperationSpec = {
  name: 'crypto.mlkemDecaps',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/pqc/mlkem/decaps',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  // `alg` is required and names the key's parameter set on firmware 1.3.1 (OAS 12486-12491; 1.2.2 quirk 2 fixed).
  required: ['alg', 'ss'],
  // The reply is the shared secret (REQ-API-009): errors never carry the body.
  sensitive: true,
};

/**
 * `POST /api/crypto/pqc/xwing/encaps`: one token holding both key scopes,
 * `kid` first (OAS 7197-7199, 265-268).
 */
// implements: REQ-OPS-021, REQ-AUTH-005
export const CRYPTO_XWING_ENCAPS: OperationSpec = {
  name: 'crypto.xwingEncaps',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/pqc/xwing/encaps',
  scope: ['keymgmt:use:{kid}', 'keymgmt:use:{ext_kid}'],
  tlsOnly: true,
  required: ['alg', 'ss', 'ct'],
  // The reply carries the shared secret (REQ-API-009): errors never carry the body.
  sensitive: true,
};

/** `POST /api/crypto/pqc/xwing/decaps`: the scopes of {@link CRYPTO_XWING_ENCAPS} (OAS 7275-7276). */
// implements: REQ-OPS-022, REQ-AUTH-005
export const CRYPTO_XWING_DECAPS: OperationSpec = {
  name: 'crypto.xwingDecaps',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/pqc/xwing/decaps',
  scope: ['keymgmt:use:{kid}', 'keymgmt:use:{ext_kid}'],
  tlsOnly: true,
  required: ['alg', 'ss'],
  // The reply is the shared secret (REQ-API-009): errors never carry the body.
  sensitive: true,
};

export const CRYPTO_MLDSA_SIGN: OperationSpec = {
  name: 'crypto.mldsaSign',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/pqc/mldsa/sign',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: ['alg', 'sign'],
};

export const CRYPTO_MLDSA_VERIFY: OperationSpec = {
  name: 'crypto.mldsaVerify',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/pqc/mldsa/verify',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  // The verdict is the required boolean `verified` of a 200 reply, never an empty body (REQ-OPS-004).
  required: ['verified'],
};

/**
 * `GET /api/crypto/random`: 32 random bytes. No key and no scope: any valid
 * token on an initialised device, none on one that is not initialised
 * (OAS 250-257, 6886-6889); HTTPS only.
 */
// implements: REQ-OPS-017, REQ-AUTH-030, REQ-SYS-017
export const CRYPTO_RANDOM: OperationSpec = {
  name: 'crypto.random',
  group: 'crypto',
  method: 'GET',
  path: '/api/crypto/random',
  scope: ANY_TOKEN,
  tlsOnly: true,
  required: ['rnd'],
  // Random output is secret material (REQ-API-009): errors never carry the body.
  sensitive: true,
  freshDevice: true,
};

/** `GET /api/crypto/random/{n}`: `n` random bytes, 1..8192 in decimal (OAS 9038-9048). */
export const CRYPTO_RANDOM_N: OperationSpec = { ...CRYPTO_RANDOM, path: '/api/crypto/random/{n}' };

/** `POST /api/crypto/kdf`: HKDF or SP 800-108 output from a stored HMAC key (OAS 6739-6870). */
export const CRYPTO_KDF: OperationSpec = {
  name: 'crypto.kdf',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/kdf',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: ['okm'],
  // The reply is key material (REQ-API-009): errors never carry the body.
  sensitive: true,
};

/** `POST /api/crypto/hmac/otp` without `code`: the reply is `{code, step}` (OAS 11868-11886). */
export const CRYPTO_OTP_GENERATE: OperationSpec = {
  name: 'crypto.otpGenerate',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/hmac/otp',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: ['code', 'step'],
  // A one-time code is a credential (REQ-API-009): errors never carry the body.
  sensitive: true,
};

/** `POST /api/crypto/hmac/otp` with `code`: the reply is `{verified}`, plus `step` on a match (OAS 11868-11886). */
export const CRYPTO_OTP_VERIFY: OperationSpec = {
  name: 'crypto.otpVerify',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/hmac/otp',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  // The verdict is the required boolean `verified` of a 200 reply, never an empty body (REQ-OPS-004).
  required: ['verified'],
  // The request carries the code under test (REQ-API-009): errors never carry the body.
  sensitive: true,
};

/** Operations of this module. */
export const CRYPTO_OPERATIONS: readonly OperationSpec[] = [
  CRYPTO_RANDOM,
  CRYPTO_RANDOM_N,
  CRYPTO_KDF,
  CRYPTO_OTP_GENERATE,
  CRYPTO_OTP_VERIFY,
  CRYPTO_MLKEM_ENCAPS,
  CRYPTO_MLKEM_DECAPS,
  CRYPTO_XWING_ENCAPS,
  CRYPTO_XWING_DECAPS,
  CRYPTO_MLDSA_SIGN,
  CRYPTO_MLDSA_VERIFY,
  ...HPKE_OPERATIONS,
  CRYPTO_ECDH,
  CRYPTO_ECDH_HKDF,
  CRYPTO_HMAC,
  CRYPTO_WRAP,
  CRYPTO_UNWRAP,
  CRYPTO_HMAC_VERIFY,
  CRYPTO_SIGN,
  CRYPTO_VERIFY,
  CRYPTO_ENCRYPT,
  CRYPTO_DECRYPT,
];

/** Hash algorithms: the HMAC digest in the agreed-key mode (`CryptoHmacAlg`, OAS 11681-11692), and the optional digest of an ECDH secret (OAS 12295-12300). */
export const HASH_ALGORITHMS = Object.freeze(['SHA2-256', 'SHA2-384', 'SHA2-512', 'SHA3-256', 'SHA3-384', 'SHA3-512'] as const);

/** A hash algorithm. */
export type HashAlgorithm = (typeof HASH_ALGORITHMS)[number];

/** Largest HKDF context (`hkdfCtx`) of the agreed-key mode, and largest HKDF info of {@link CryptoApi.ecdhHkdf}, in bytes (OAS 11662-11670, 12261-12267). */
export const MAX_HKDF_CONTEXT_BYTES = 128;
/** Largest HKDF salt (`hkdfSalt`) of the agreed-key mode and of {@link CryptoApi.ecdhHkdf}, in bytes (OAS 11672-11679, 12254-12260). */
export const MAX_HKDF_SALT_BYTES = 128;

/** The reserved start of a caller's HKDF context, `encedo-` in ASCII: the device answers 400 (OAS 385-387). */
const RESERVED_HKDF_PREFIX: readonly number[] = [0x65, 0x6e, 0x63, 0x65, 0x64, 0x6f, 0x2d];

/**
 * HKDF algorithms of {@link CryptoApi.ecdhHkdf}: HKDF (RFC 5869) with
 * SHA-256, SHA-384 or SHA-512 and the ECDH secret as input key material
 * (OAS 12295-12312).
 */
export const ECDH_HKDF_ALGORITHMS = Object.freeze(['HKDF-SHA2-256', 'HKDF-SHA2-384', 'HKDF-SHA2-512'] as const);

/** An HKDF algorithm of {@link CryptoApi.ecdhHkdf}. */
export type EcdhHkdfAlgorithm = (typeof ECDH_HKDF_ALGORITHMS)[number];

/** Most derivations one {@link CryptoApi.ecdhHkdf} call takes (`hkdf_args`, OAS 12336-12346). */
export const MAX_ECDH_HKDF_DERIVATIONS = 8;
/** Shortest HKDF output of {@link CryptoApi.ecdhHkdf}, in bytes (`hkdf_len`, OAS 12268-12274). */
export const MIN_HKDF_OUTPUT_BYTES = 16;
/** Longest HKDF output of {@link CryptoApi.ecdhHkdf}, in bytes (`hkdf_len`, OAS 12268-12274). */
export const MAX_HKDF_OUTPUT_BYTES = 128;

/** The output length the device uses when a derivation gives none: the hash length (OAS 12268-12274). */
const DEFAULT_HKDF_OUTPUT_BYTES: Readonly<Record<EcdhHkdfAlgorithm, number>> = { 'HKDF-SHA2-256': 32, 'HKDF-SHA2-384': 48, 'HKDF-SHA2-512': 64 };

/**
 * The agreed-key mode of a symmetric operation (ARCHITECTURE.md §6): the
 * device runs ECDH between the stored key `kid` and `peer`, and uses the
 * result as the working key — the raw secret directly for HMAC; for the
 * cipher and wrap operations a key derived by HKDF-SHA512 with the secret
 * as input key material, `hkdfSalt` as salt (none when omitted), and as
 * info a fixed label followed by `hkdfCtx` — `encedo-encrypt:v1:<alg in
 * lower case>:` for encrypt and decrypt, `encedo-wrap:v1:aes<bits>:` for
 * wrap and unwrap — of the key size of `alg` (OAS 6008-6009, 6313-6314).
 * The inverse operation needs the same pair, `hkdfCtx` and `hkdfSalt`.
 */
export interface AgreedKeyParams {
  /** The peer public key; its presence selects the agreed-key mode. */
  peer?: KeyPeer | undefined;
  /**
   * HKDF context, 1 to 128 bytes, appended to the fixed info label; cipher
   * and wrap operations in the agreed-key mode only. It may not start with
   * the ASCII bytes `encedo-`, which the device reserves (400). Omit for
   * none; an empty value is refused.
   */
  hkdfCtx?: Uint8Array | undefined;
  /** HKDF salt, 1 to 128 bytes; cipher and wrap operations in the agreed-key mode only. Omit for none; an empty value is refused. */
  hkdfSalt?: Uint8Array | undefined;
}

function validateHash(alg: unknown): HashAlgorithm {
  if (!(HASH_ALGORITHMS as readonly string[]).includes(alg as string)) {
    throw new HemValidationError(`Invalid alg: must be one of ${HASH_ALGORITHMS.join(', ')}`, { parameter: 'alg' });
  }
  return alg as HashAlgorithm;
}

/** The `alg` of {@link CryptoApi.ecdh}: a hash name; an `HKDF-*` name belongs to {@link CryptoApi.ecdhHkdf}, which sends the HKDF inputs. */
function validateEcdhDigest(alg: unknown): HashAlgorithm {
  if (typeof alg === 'string' && alg.startsWith('HKDF-')) {
    throw new HemValidationError('Invalid alg: crypto.ecdh takes a hash name; for HKDF output use crypto.ecdhHkdf', { parameter: 'alg' });
  }
  return validateHash(alg);
}

/** The `hkdf_args` items of {@link CryptoApi.ecdhHkdf} and the output length the reply must carry for each. */
// implements: REQ-OPS-016
function hkdfArgs(alg: EcdhHkdfAlgorithm, derivations: unknown): { items: Record<string, unknown>[]; lengths: number[] } {
  if (!Array.isArray(derivations) || derivations.length === 0 || derivations.length > MAX_ECDH_HKDF_DERIVATIONS) {
    throw new HemValidationError(`Invalid derivations: give 1 to ${MAX_ECDH_HKDF_DERIVATIONS} derivations`, { parameter: 'derivations' });
  }
  const items: Record<string, unknown>[] = [];
  const lengths: number[] = [];
  derivations.forEach((derivation: unknown, i) => {
    const at = `derivations[${i}]`;
    if (typeof derivation !== 'object' || derivation === null || Array.isArray(derivation)) {
      throw new HemValidationError(`Invalid ${at}: must be an object with optional salt, info and length`, { parameter: at });
    }
    const { salt, info, length } = derivation as HkdfDerivation;
    // Each item carries only the fields the caller gave: an absent salt is none, an absent info empty (OAS 12254-12267).
    const item: Record<string, unknown> = {};
    const saltField = hkdfSaltField(salt, `${at}.salt`);
    if (saltField !== undefined) item['hkdf_salt'] = saltField;
    const infoField = hkdfInfoField(info, `${at}.info`);
    if (infoField !== undefined) item['hkdf_ctx'] = infoField;
    if (length !== undefined) {
      if (!Number.isInteger(length) || length < MIN_HKDF_OUTPUT_BYTES || length > MAX_HKDF_OUTPUT_BYTES) {
        throw new HemValidationError(`Invalid ${at}.length: must be an integer from ${MIN_HKDF_OUTPUT_BYTES} to ${MAX_HKDF_OUTPUT_BYTES}`, { parameter: `${at}.length` });
      }
      item['hkdf_len'] = length;
    }
    items.push(item);
    lengths.push(length ?? DEFAULT_HKDF_OUTPUT_BYTES[alg]);
  });
  return { items, lengths };
}

/**
 * The `hkdf` array of an {@link CryptoApi.ecdhHkdf} reply: exactly one
 * output per derivation, each of its length, and no `ecdh` beside it
 * (OAS 12348-12362). The errors name the position only, never an output.
 */
// implements: REQ-OPS-016, REQ-API-009
function readHkdfOutputs(r: ResponseObject, lengths: readonly number[]): Uint8Array[] {
  const spec = CRYPTO_ECDH_HKDF;
  const fail = (what: string): HemProtocolError => new HemProtocolError(`${spec.name}: ${what}`, { operation: spec.name });
  if (r['ecdh'] !== undefined) throw fail('the reply carries "ecdh" beside "hkdf"; a reply to hkdf_args never carries the shared secret');
  const outputs = r['hkdf'];
  if (!Array.isArray(outputs)) throw fail('response field "hkdf" is not an array');
  if (outputs.length !== lengths.length) throw fail(`response field "hkdf" holds ${outputs.length} outputs for ${lengths.length} derivations`);
  return outputs.map((output: unknown, i) => {
    let bytes: Uint8Array | undefined;
    try {
      bytes = typeof output === 'string' ? base64ToBytes(output) : undefined;
    } catch {
      bytes = undefined;
    }
    if (bytes === undefined) throw fail(`output ${i} of "hkdf" is not a base64 string`);
    if (bytes.length !== lengths[i]) throw fail(`output ${i} of "hkdf" is ${bytes.length} bytes, not the ${lengths[i]} requested`);
    return bytes;
  });
}

/** The reading added to the 403 of a raw ECDH request (REQ-OPS-010). */
const RAW_ECDH_403 =
  'without alg the device returns the raw secret only with the device policy raw_ecdh_enabled or for a key created with mode ECDH_RAW (or ECDH_RAW,ExDSA); give alg, use crypto.ecdhHkdf or such a key (a token without the scope keymgmt:use:<kid> is the other reading)';

/**
 * The reading added to a 400 of the KDF route (REQ-OPS-018). Every field cause
 * of the 400 is refused before sending, so what is left is the key type or a
 * request the device refused as malformed (OAS 6767-6770, 6822-6829). Fixed
 * text: the call is `sensitive`, and the message carries no field (REQ-API-009).
 */
const KDF_400 =
  'the key is not an HMAC SHA2-256 / SHA2-384 / SHA2-512 key (a SHA3-*, SHA1, AES or asymmetric key), or the device refused the request as malformed (the fields were checked before sending)';

/** The readings added to a 406 of the HMAC route without a peer (REQ-OPS-001, OAS 5348-5351, 5405-5410). */
const HMAC_406 =
  'without a peer this route answers 406 for every failure of the operation: an unknown key, a key repository that is not ready, a stored key that is not an HMAC key (SHA1, AES or asymmetric), or an HMAC failure';

/** The readings added to a 406 of the HMAC route with a peer, the agreed-key mode (REQ-OPS-015, OAS 5348-5351, 5405-5410). */
const HMAC_406_AGREED =
  'with a peer this route answers 406 for every failure of the operation: an unknown kid or a key repository that is not ready, a kid that is not an ECDH private key, an ext_kid not found, without ECDH or on another curve, a peer key of the wrong length or not a valid point, or an ECDH or HMAC failure';

/** The readings added to a 404 of the HMAC verify route without a peer (REQ-OPS-005, OAS 5491-5494, 5542-5546). */
const HMAC_VERIFY_404 = 'an unknown key, a key repository that is not ready or unreadable, or a stored symmetric key that is not an HMAC key (AES or SHA1)';

/** Whether `bytes` starts with the reserved HKDF prefix `encedo-`. */
function hasReservedHkdfPrefix(bytes: Uint8Array): boolean {
  return bytes.length >= RESERVED_HKDF_PREFIX.length && RESERVED_HKDF_PREFIX.every((byte, i) => bytes[i] === byte);
}

/**
 * The wire form of an optional HKDF info (`hkdf_ctx`): 1 to 128 bytes, not
 * starting with the ASCII bytes `encedo-`, which the device reserves for its
 * own labels (400, OAS 385-387, 11662-11670, 12261-12267); `undefined` when
 * absent. Shared by the agreed-key mode and {@link CryptoApi.ecdhHkdf}.
 */
// implements: REQ-API-019, REQ-OPS-015, REQ-OPS-016
function hkdfInfoField(value: unknown, parameter: string): string | undefined {
  const info = validateOptionalBytes(value, parameter, MAX_HKDF_CONTEXT_BYTES);
  if (info === undefined) return undefined;
  if (hasReservedHkdfPrefix(info)) throw new HemValidationError(`Invalid ${parameter}: an HKDF info starting with "encedo-" is reserved by the device`, { parameter });
  return bytesToBase64(info);
}

/** The wire form of an optional HKDF salt (`hkdf_salt`): 1 to 128 bytes (OAS 11672-11679, 12254-12260); `undefined` when absent. */
// implements: REQ-API-019, REQ-OPS-015, REQ-OPS-016
function hkdfSaltField(value: unknown, parameter: string): string | undefined {
  const salt = validateOptionalBytes(value, parameter, MAX_HKDF_SALT_BYTES);
  return salt === undefined ? undefined : bytesToBase64(salt);
}

/**
 * Add the agreed-key fields to a body: `ext_kid` or `pubkey` from `peer`,
 * and `hkdf_ctx` / `hkdf_salt` when the operation derives through HKDF.
 * Without a peer, a context or salt is refused (the device validates and
 * ignores them, OAS 11662-11679); on HMAC, which has no HKDF fields
 * (OAS 11724-11749), too. The 0.2.1 name `ctx` is refused at run time: the
 * device ignores unknown fields (OAS 85-86), so sending or dropping it
 * would derive another key without a word.
 */
// implements: REQ-OPS-015
function addAgreedKey(body: Record<string, unknown>, params: AgreedKeyParams, hkdf: boolean): boolean {
  if ((params as { ctx?: unknown }).ctx !== undefined) {
    throw new HemValidationError(`Invalid ctx: the agreed-key context is ${hkdf ? 'hkdfCtx (with hkdfSalt) since 1.0.0' : 'not a parameter of HMAC'}`, { parameter: 'ctx' });
  }
  const given = params.hkdfCtx !== undefined ? 'hkdfCtx' : params.hkdfSalt !== undefined ? 'hkdfSalt' : undefined;
  if (params.peer === undefined) {
    if (given !== undefined) throw new HemValidationError(`Invalid ${given}: the HKDF inputs apply to the agreed-key mode only; give a peer`, { parameter: given });
    return false;
  }
  // A raw peer key over 70 bytes is 400 before the operation (OAS 11650-11660, 5387-5393).
  Object.assign(body, peerFields(params.peer, 'peer', { maxPubkeyBytes: MAX_PEER_PUBKEY_BYTES }));
  if (given !== undefined && !hkdf) throw new HemValidationError(`Invalid ${given}: HMAC uses the raw ECDH secret; it has no HKDF inputs`, { parameter: given });
  // implements: REQ-API-019 — a present but empty hkdf_ctx or hkdf_salt is 400 (OAS 11662-11679).
  const ctx = hkdfInfoField(params.hkdfCtx, 'hkdfCtx');
  if (ctx !== undefined) body['hkdf_ctx'] = ctx;
  const salt = hkdfSaltField(params.hkdfSalt, 'hkdfSalt');
  if (salt !== undefined) body['hkdf_salt'] = salt;
  return true;
}

/** HMAC body: `alg` is required with a peer (the raw ECDH secret is the key) and refused without one (the stored key's type decides). */
function addHmacMode(body: Record<string, unknown>, params: AgreedKeyParams & { alg?: HashAlgorithm | undefined }): void {
  const agreed = addAgreedKey(body, params, false);
  if (agreed) {
    if (params.alg === undefined) throw new HemValidationError('Invalid alg: the agreed-key mode of HMAC needs a hash algorithm', { parameter: 'alg' });
    body['alg'] = validateHash(params.alg);
  } else if (params.alg !== undefined) {
    // ARCHITECTURE.md §6 quirk 10: with a stored key the device ignores alg; refusing it keeps callers from relying on it.
    throw new HemValidationError('Invalid alg: with a stored key its type decides the hash; alg applies to the agreed-key mode only', { parameter: 'alg' });
  }
}

/** Random bytes {@link CryptoApi.random} returns when no length is given (OAS 6879-6880). */
export const DEFAULT_RANDOM_BYTES = 32;
/** Most random bytes one {@link CryptoApi.random} call returns (`API_CRYPTO_RANDOM_MAX`, OAS 9038-9048). */
export const MAX_RANDOM_BYTES = 8192;

/**
 * Algorithms of {@link CryptoApi.kdf} (`alg`, OAS 12378-12385): HKDF
 * (RFC 5869, the stored key as input key material) and the NIST
 * SP 800-108r1 KDF in counter mode with an HMAC PRF.
 */
export const KDF_ALGORITHMS = Object.freeze(['HKDF', 'SP800-108'] as const);

/** An algorithm of {@link CryptoApi.kdf}. */
export type KdfAlgorithm = (typeof KDF_ALGORITHMS)[number];

/** Shortest output of {@link CryptoApi.kdf}, in bytes (`len`, OAS 12386-12391). */
export const MIN_KDF_OUTPUT_BYTES = 16;
/** Longest output of {@link CryptoApi.kdf}, in bytes (`len`, OAS 12386-12391). */
export const MAX_KDF_OUTPUT_BYTES = 128;
/** Largest salt and largest info of {@link CryptoApi.kdf}, in bytes (OAS 12392-12407). */
const MAX_KDF_INPUT_BYTES = 128;

/** Parameters of {@link CryptoApi.kdf}. */
export interface KdfParams {
  /** Stored HMAC key of type `SHA2-256`, `SHA2-384` or `SHA2-512`; its type is the PRF hash. */
  kid: string;
  /** `HKDF` or `SP800-108` (one of {@link KDF_ALGORITHMS}). */
  alg: KdfAlgorithm;
  /** Output length in bytes, an integer from 16 to 128, sent as `len`. */
  length: number;
  /** HKDF salt, 1 to 128 bytes; `HKDF` only (refused with `SP800-108`). Omit for none; an empty value is refused. */
  salt?: Uint8Array | undefined;
  /**
   * 1 to 128 bytes: the HKDF info, or for `SP800-108` the fixed input data
   * between the counter and the length (normally `Label || 0x00 ||
   * Context`, built by the caller). It may not start with the ASCII bytes
   * `encedo-`, which the device reserves (400); absent, the info is empty.
   * Omit for none; an empty value is refused.
   */
  info?: Uint8Array | undefined;
}

/** OTP modes of {@link CryptoApi.otpGenerate} and {@link CryptoApi.otpVerify} (OAS 11821-11826). */
export const OTP_MODES = Object.freeze(['TOTP', 'HOTP'] as const);

/** An OTP mode: TOTP (RFC 6238, time steps) or HOTP (RFC 4226, a counter). */
export type OtpMode = (typeof OTP_MODES)[number];

/** Shortest TOTP step, in seconds (`period`, OAS 11834-11840). */
export const MIN_OTP_PERIOD_SECONDS = 15;
/** Longest TOTP step, in seconds (`period`, OAS 11834-11840). */
export const MAX_OTP_PERIOD_SECONDS = 300;
/** Widest verification window of {@link CryptoApi.otpVerify} (`window`, OAS 11859-11866). */
export const MAX_OTP_WINDOW = 10;

/** The device defaults: 6 digits, a 30-second step, a window of 1 (OAS 11832, 11838, 11863). */
const DEFAULT_OTP_DIGITS = 6;
const DEFAULT_OTP_PERIOD = 30;
const DEFAULT_OTP_WINDOW = 1;
/** Largest `time` and `counter`, 2^53 - 1 (OAS 11844, 11851). */
const MAX_OTP_MOVING_FACTOR = Number.MAX_SAFE_INTEGER;

/** A TOTP request (RFC 6238): the step is floor(`time` / `period`). */
export interface TotpParams {
  /** Stored `SHA1` key: the 20-byte seed, made by `keys.create` or `keys.derive` with type `SHA1`. */
  kid: string;
  mode: 'TOTP';
  /** Code length, 6 or 8 digits; the device default is 6. */
  digits?: 6 | 8 | undefined;
  /** Step length in seconds, an integer from 15 to 300; the device default is 30. */
  period?: number | undefined;
  /**
   * Unix time in seconds, an integer from 0 to 2^53 - 1. Omit to use the
   * device clock, which must be set (a check-in sets it); otherwise the
   * device answers 409.
   */
  time?: number | undefined;
  /** Not a TOTP parameter: refused when given. */
  counter?: undefined;
}

/** A HOTP request (RFC 4226): the moving factor is `counter`. */
export interface HotpParams {
  /** Stored `SHA1` key: the 20-byte seed, made by `keys.create` or `keys.derive` with type `SHA1`. */
  kid: string;
  mode: 'HOTP';
  /** Code length, 6 or 8 digits; the device default is 6. */
  digits?: 6 | 8 | undefined;
  /** The counter, an integer from 0 to 2^53 - 1; required. */
  counter: number;
  /** Not a HOTP parameter: refused when given. */
  period?: undefined;
  /** Not a HOTP parameter: refused when given. */
  time?: undefined;
}

/** Parameters of {@link CryptoApi.otpGenerate}: a TOTP or a HOTP request. */
export type OtpParams = TotpParams | HotpParams;

/** Parameters of {@link CryptoApi.otpVerify}: the request of {@link OtpParams} plus the code to check. */
export type OtpVerifyParams = OtpParams & {
  /** The code to check: exactly `digits` (default 6) decimal digits, leading zeros kept. */
  code: string;
  /**
   * Steps to search around the request, an integer from 0 to 10; the device
   * default is 1. TOTP checks the steps T - window (not below 0) to
   * T + window, HOTP the counters `counter` to `counter + window`.
   */
  window?: number | undefined;
};

/** Result of {@link CryptoApi.otpGenerate}. */
export interface OtpCode {
  /** The code, exactly `digits` decimal digits with leading zeros. A credential: do not log it. */
  readonly code: string;
  /** The step used: the TOTP step T or the HOTP counter. */
  readonly step: number;
}

/** Result of {@link CryptoApi.otpVerify}. */
export interface OtpVerification {
  /** `true` when the code matches a step inside the window. */
  readonly verified: boolean;
  /** The matching step (TOTP step or HOTP counter), present exactly when `verified` is `true`. Store it and refuse a later step that is not larger. */
  readonly step?: number;
}

/** Bytes of a secret reply field, of exactly `length`: the errors carry neither the bytes nor their text (REQ-API-009). */
// implements: REQ-API-009
function readSecretBytes(spec: OperationSpec, r: ResponseObject, field: string, length: number): Uint8Array {
  const fail = (what: string): HemProtocolError => new HemProtocolError(`${spec.name}: response field "${field}" ${what}`, { operation: spec.name });
  const value = r[field];
  let bytes: Uint8Array | undefined;
  try {
    bytes = typeof value === 'string' ? base64ToBytes(value) : undefined;
  } catch {
    bytes = undefined;
  }
  if (bytes === undefined) throw fail('is not a base64 string');
  if (bytes.length !== length) throw fail(`is ${bytes.length} bytes, not the ${length} requested`);
  return bytes;
}

/** An integer in `min..max`, or `HemValidationError` naming `parameter`. */
function requireInteger(value: unknown, parameter: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new HemValidationError(`Invalid ${parameter}: must be an integer from ${min} to ${max}`, { parameter });
  }
  return value;
}

/** The body of a KDF request, checked in the device's order (OAS 6783-6784): `alg`, `len`, `salt`, `info`. */
// implements: REQ-OPS-018, REQ-API-019
function kdfBody(params: KdfParams): { kid: string; length: number; body: Record<string, unknown> } {
  const kid = validateKid(params?.kid);
  if (!(KDF_ALGORITHMS as readonly string[]).includes(params.alg as string)) {
    throw new HemValidationError(`Invalid alg: must be one of ${KDF_ALGORITHMS.join(', ')}`, { parameter: 'alg' });
  }
  const length = requireInteger(params.length, 'length', MIN_KDF_OUTPUT_BYTES, MAX_KDF_OUTPUT_BYTES);
  const body: Record<string, unknown> = { kid, alg: params.alg, len: length };
  // A present but empty salt or info is 400 (OAS 12392-12407, 6822-6826): "omit for none".
  const salt = validateOptionalBytes(params.salt, 'salt', MAX_KDF_INPUT_BYTES);
  if (salt !== undefined) {
    if (params.alg !== 'HKDF') throw new HemValidationError('Invalid salt: a salt applies to HKDF only; SP800-108 takes none', { parameter: 'salt' });
    body['salt'] = bytesToBase64(salt);
  }
  const info = validateOptionalBytes(params.info, 'info', MAX_KDF_INPUT_BYTES);
  if (info !== undefined) {
    // The reserved prefix of OAS 385-387 covers the kdf info as well.
    if (hasReservedHkdfPrefix(info)) throw new HemValidationError('Invalid info: an info starting with "encedo-" is reserved by the device', { parameter: 'info' });
    body['info'] = bytesToBase64(info);
  }
  return { kid, length, body };
}

/** What an OTP reply's step is checked against: the step the request names, and the window of a verification. */
interface OtpExpectation {
  readonly digits: number;
  /** The HOTP counter or the TOTP step of `time`; `undefined` for TOTP on the device clock. */
  readonly step: number | undefined;
  readonly mode: OtpMode;
}

/**
 * The body of an OTP request, checked in the device's order (OAS 5615-5617):
 * `mode`, `digits`, `period`, `time`, `counter`. `time` and `counter` go as
 * integers: the reference truncates a fraction, the virtual HEM refuses it.
 */
// implements: REQ-OPS-019
function otpBody(params: OtpParams): { kid: string; body: Record<string, unknown>; expected: OtpExpectation } {
  const kid = validateKid(params?.kid);
  const { mode } = params;
  if (!(OTP_MODES as readonly string[]).includes(mode as string)) throw new HemValidationError(`Invalid mode: must be one of ${OTP_MODES.join(', ')}`, { parameter: 'mode' });
  const body: Record<string, unknown> = { kid, mode };
  const loose = params as { digits?: unknown; period?: unknown; time?: unknown; counter?: unknown };
  if (loose.digits !== undefined) {
    if (loose.digits !== 6 && loose.digits !== 8) throw new HemValidationError('Invalid digits: must be 6 or 8', { parameter: 'digits' });
    body['digits'] = loose.digits;
  }
  const digits = (loose.digits as number | undefined) ?? DEFAULT_OTP_DIGITS;
  const notFor = (parameter: string, other: OtpMode): HemValidationError => new HemValidationError(`Invalid ${parameter}: not a parameter of ${other}`, { parameter });
  if (loose.period !== undefined) {
    if (mode === 'HOTP') throw notFor('period', 'HOTP');
    body['period'] = requireInteger(loose.period, 'period', MIN_OTP_PERIOD_SECONDS, MAX_OTP_PERIOD_SECONDS);
  }
  if (loose.time !== undefined) {
    if (mode === 'HOTP') throw notFor('time', 'HOTP');
    body['time'] = requireInteger(loose.time, 'time', 0, MAX_OTP_MOVING_FACTOR);
  }
  if (mode === 'TOTP') {
    if (loose.counter !== undefined) throw notFor('counter', 'TOTP');
    const time = body['time'] as number | undefined;
    const period = (body['period'] as number | undefined) ?? DEFAULT_OTP_PERIOD;
    return { kid, body, expected: { digits, mode, step: time === undefined ? undefined : Math.floor(time / period) } };
  }
  if (loose.counter === undefined) throw new HemValidationError('Invalid counter: HOTP needs a counter', { parameter: 'counter' });
  body['counter'] = requireInteger(loose.counter, 'counter', 0, MAX_OTP_MOVING_FACTOR);
  return { kid, body, expected: { digits, mode, step: body['counter'] as number } };
}

/** The message added to a 409 of a TOTP request on the device clock (REQ-OPS-019). */
const TOTP_CLOCK_409 = 'a TOTP request without time uses the device clock, which may not be set: run system.checkin() or pass time (409 also means busy, not initialised or a key repository that is not ready)';

/**
 * The reading added to a 400 of the OTP route (REQ-OPS-019, REQ-OPS-020). Every
 * field cause is refused before sending, so what is left is the key type or a
 * request the device refused as malformed (OAS 5682-5690). Fixed text: the
 * message never carries the code (REQ-API-009).
 */
const OTP_400 = 'the stored key is not a SHA1 key, or the device refused the request as malformed (the fields were checked before sending)';

/**
 * Run an OTP request; a 409 of a TOTP request without `time` gets the clock
 * reading in its message, and a 400 the key-type reading.
 */
// implements: REQ-OPS-019, REQ-OPS-020
async function invokeOtp<T>(params: OtpParams, spec: OperationSpec, send: () => Promise<T>): Promise<T> {
  try {
    return await send();
  } catch (error) {
    // Only the reply of the OTP route itself: a 400 or 409 of the login this call ran keeps its own message.
    if (params.mode === 'TOTP' && params.time === undefined && error instanceof HemDeviceStateError && error.status === 409 && error.operation === spec.name) {
      throw copyError(error, {}, `${error.message}: ${TOTP_CLOCK_409}`);
    }
    if (error instanceof HemBadRequestError && error.status === 400 && error.operation === spec.name) throw copyError(error, {}, `${error.message}: ${OTP_400}`);
    throw error;
  }
}

/** The step of an OTP reply: a non-negative integer, equal to the requested step, or for a verification inside the window. */
function checkOtpStep(spec: OperationSpec, step: number, expected: OtpExpectation, window?: number): number {
  const fail = (what: string): HemProtocolError => new HemProtocolError(`${spec.name}: ${what}`, { operation: spec.name });
  if (step < 0) throw fail(`response field "step" is ${step}, not a step`);
  if (expected.step === undefined) return step;
  if (window === undefined) {
    // [C-SDK]: firmware 1.3.1 may print a step above 2^31 - 1 wrongly; a step other than the requested one is never returned.
    if (step !== expected.step) throw fail(`response field "step" is ${step}, not the requested ${expected.mode === 'HOTP' ? 'counter' : 'step'} ${expected.step}`);
    return step;
  }
  // TOTP checks T - window (not below 0) .. T + window, HOTP counter .. counter + window (OAS 11859-11866).
  const low = expected.mode === 'HOTP' ? expected.step : Math.max(0, expected.step - window);
  const high = expected.step + window;
  if (step < low || step > high) throw fail(`response field "step" is ${step}, outside the window ${low}..${high}`);
  return step;
}

/** ML-KEM ciphertext sizes in bytes, by parameter set (FIPS 203; OAS 12465-12468). */
export const MLKEM_CIPHERTEXT_BYTES = Object.freeze({ MLKEM512: 768, MLKEM768: 1088, MLKEM1024: 1568 } as const);
/** ML-DSA signature sizes in bytes, by parameter set (FIPS 204; OAS 12742-12745). */
export const MLDSA_SIGNATURE_BYTES = Object.freeze({ MLDSA44: 2420, MLDSA65: 3309, MLDSA87: 4627 } as const);
/** The shared secret of ML-KEM and of X-Wing, in bytes (OAS 12439-12444). */
export const MLKEM_SHARED_SECRET_BYTES = 32;
/** The X-Wing ciphertext `ct_M || ct_X`, in bytes: 1088 + 32 (OAS 7180-7182, 12504-12515). */
export const XWING_CIPHERTEXT_BYTES = 1120;
/**
 * The X-Wing public key `pk_M || pk_X`, in bytes: the 1184-byte ML-KEM-768
 * public key followed by the 32-byte X25519 public key, assembled by the
 * caller from `keys.get` of the two keys (OAS 7176-7178).
 */
export const XWING_PUBLIC_KEY_BYTES = 1216;

/**
 * Modes of {@link CryptoApi.mldsaSign} and {@link CryptoApi.mldsaVerify}
 * (OAS 7600-7610, 12703-12711): `ML-DSA`, pure ML-DSA (the default; `msg`
 * is the message, 1 to 2048 bytes); `HashML-DSA-SHA256`, `-SHA384` and
 * `-SHA512`, HashML-DSA (FIPS 204 §5.4; `msg` is the caller's digest of
 * exactly 32, 48 or 64 bytes, and the signature verifies only in the same
 * mode); `ML-DSA-mu`, external mu (`msg` is the caller's
 * mu = SHAKE256(SHAKE256(pk, 64) || 0x00 || len(ctx) || ctx || message, 64),
 * exactly 64 bytes, and no `ctx`; the result is an ordinary pure ML-DSA
 * signature of the message, the way to sign a message longer than 2048
 * bytes).
 */
export const MLDSA_MODES = Object.freeze(['ML-DSA', 'HashML-DSA-SHA256', 'HashML-DSA-SHA384', 'HashML-DSA-SHA512', 'ML-DSA-mu'] as const);

/** An ML-DSA mode. */
export type MldsaMode = (typeof MLDSA_MODES)[number];

/** The exact `msg` length of a mode; the pure mode takes 1..2048 bytes (OAS 12703-12711). */
const MLDSA_MODE_MESSAGE_BYTES: Readonly<Record<MldsaMode, number | undefined>> = {
  'ML-DSA': undefined,
  'HashML-DSA-SHA256': 32,
  'HashML-DSA-SHA384': 48,
  'HashML-DSA-SHA512': 64,
  'ML-DSA-mu': 64,
};

/** Parameters of {@link CryptoApi.mlkemEncaps}. */
export interface MlkemEncapsParams {
  /** Stored ML-KEM key with a public part: a key pair, an imported public key, or a key of mode `HPKE`. */
  kid: string;
}

/** Result of {@link CryptoApi.mlkemEncaps} and {@link CryptoApi.xwingEncaps}. */
export interface MlkemEncapsulation {
  /**
   * Parameter-set name as the device reports it: `MLKEM512`, `MLKEM768` or
   * `MLKEM1024` from {@link CryptoApi.mlkemEncaps}; `X-Wing` from
   * {@link CryptoApi.xwingEncaps}.
   */
  readonly alg: string;
  /** The 32-byte shared secret. */
  readonly sharedSecret: Uint8Array;
  /** The ciphertext to hand to the key's holder: 768, 1088 or 1568 bytes for ML-KEM, 1120 for X-Wing. */
  readonly ciphertext: Uint8Array;
}

/** Parameters of {@link CryptoApi.mlkemDecaps}. */
export interface MlkemDecapsParams {
  /** Stored ML-KEM private key, made in the device, not of mode `HPKE`. */
  kid: string;
  /** Ciphertext from encapsulation; exactly the size of the key's parameter set: 768, 1088 or 1568 bytes. */
  ct: Uint8Array;
}

/** Result of {@link CryptoApi.mlkemDecaps} and {@link CryptoApi.xwingDecaps}. */
export interface MlkemDecapsulation {
  /**
   * Parameter-set name as the device reports it: `MLKEM512`, `MLKEM768` or
   * `MLKEM1024` (the set of the ciphertext's size) from
   * {@link CryptoApi.mlkemDecaps}; `X-Wing` from {@link CryptoApi.xwingDecaps}.
   */
  readonly alg: string;
  /** The 32-byte shared secret. */
  readonly sharedSecret: Uint8Array;
}

/** Parameters of {@link CryptoApi.xwingEncaps}. */
export interface XwingEncapsParams {
  /** Stored `MLKEM768` key with a public part (created or imported). */
  kid: string;
  /**
   * Stored `CURVE25519` key with the `ECDH` flag (created, derived or
   * imported; mode `ECDH` or `ECDH_RAW`), sent as `ext_kid`; it must differ
   * from `kid`.
   */
  extKid: string;
}

/** Parameters of {@link CryptoApi.xwingDecaps}. */
export interface XwingDecapsParams {
  /** Stored `MLKEM768` private key, made in the device, not of mode `HPKE`. */
  kid: string;
  /** Stored `CURVE25519` private key with the `ECDH` flag, sent as `ext_kid`; it must differ from `kid`. */
  extKid: string;
  /** The X-Wing ciphertext `ct_M || ct_X`, exactly 1120 bytes ({@link XWING_CIPHERTEXT_BYTES}). */
  ct: Uint8Array;
}

/** Parameters of {@link CryptoApi.mldsaSign}. */
export interface MldsaSignParams {
  /** Stored ML-DSA private key. */
  kid: string;
  /**
   * The input of the mode: the message, 1 to 2048 bytes (`ML-DSA`); the
   * message's digest, exactly 32, 48 or 64 bytes (`HashML-DSA-SHA256`,
   * `-SHA384`, `-SHA512`); or mu, exactly 64 bytes (`ML-DSA-mu`).
   */
  msg: Uint8Array;
  /**
   * Context, 1 to 255 bytes; the same context must be given at
   * verification. Not allowed with `ML-DSA-mu` (it is inside mu). Omit for
   * none; an empty value is refused.
   */
  ctx?: Uint8Array | undefined;
  /** One of {@link MLDSA_MODES}; sent only when given. Omitted, the device signs pure ML-DSA. */
  mode?: MldsaMode | undefined;
}

/** Result of {@link CryptoApi.mldsaSign}. */
export interface MldsaSignature {
  /** Parameter-set name as the device reports it: `MLDSA44`, `MLDSA65` or `MLDSA87`. */
  readonly alg: string;
  /** The signature: 2420, 3309 or 4627 bytes, the size of `alg`. */
  readonly signature: Uint8Array;
}

/** Parameters of {@link CryptoApi.mldsaVerify}. */
export interface MldsaVerifyParams extends MldsaSignParams {
  /** The signature to check, 1 to 4627 bytes. */
  sign: Uint8Array;
}

const MLKEM_CIPHERTEXT_SIZES: readonly number[] = Object.values(MLKEM_CIPHERTEXT_BYTES);
/** The X-Wing parameter-set name of the replies (OAS 12504-12539). */
const XWING_ALG = 'X-Wing';

/** A field of a KEM or signature reply as bytes of exactly `length`; the error names neither the value nor its text. */
function readExactBytes(spec: OperationSpec, r: ResponseObject, field: string, length: number): Uint8Array {
  const fail = (what: string): HemProtocolError => new HemProtocolError(`${spec.name}: response field "${field}" ${what}`, { operation: spec.name });
  const value = r[field];
  let bytes: Uint8Array | undefined;
  try {
    bytes = typeof value === 'string' ? base64ToBytes(value) : undefined;
  } catch {
    bytes = undefined;
  }
  if (bytes === undefined) throw fail('is not a base64 string');
  if (bytes.length !== length) throw fail(`is ${bytes.length} bytes, not ${length}`);
  return bytes;
}

/** The reply's `alg`, which must be one of `names`; the error lists the names, not the value. */
function readAlg<T extends string>(spec: OperationSpec, r: ResponseObject, names: readonly T[]): T {
  const alg = r['alg'];
  if (typeof alg !== 'string' || !(names as readonly string[]).includes(alg)) {
    throw new HemProtocolError(`${spec.name}: response field "alg" is not ${names.join(', ')}`, { operation: spec.name });
  }
  return alg as T;
}

/** The parameter-set name of an ML-KEM ciphertext size. */
function mlkemSetOf(ctLength: number): keyof typeof MLKEM_CIPHERTEXT_BYTES {
  return (Object.keys(MLKEM_CIPHERTEXT_BYTES) as (keyof typeof MLKEM_CIPHERTEXT_BYTES)[]).find((name) => MLKEM_CIPHERTEXT_BYTES[name] === ctLength) as keyof typeof MLKEM_CIPHERTEXT_BYTES;
}

/** The two key ids of an X-Wing call: both 32 hex characters, and not the same key (a duplicate scope value is refused, OAS 264-268). */
// implements: REQ-OPS-021, REQ-OPS-022
function xwingKids(params: XwingEncapsParams | undefined): { kid: string; extKid: string } {
  const kid = validateKid(params?.kid);
  const extKid = validateKid(params?.extKid, 'extKid');
  if (extKid === kid) throw new HemValidationError('Invalid extKid: must be another key than kid (an X-Wing pair is an ML-KEM-768 key and an X25519 key)', { parameter: 'extKid' });
  return { kid, extKid };
}

/**
 * The ML-DSA request fields of the mode: `msg` checked against the mode,
 * `ctx` 1..255 bytes and not with `ML-DSA-mu`, `mode` only when given
 * (OAS 7600-7612, 12703-12732).
 */
// implements: REQ-OPS-013, REQ-OPS-014, REQ-API-019
function mldsaBody(params: MldsaSignParams): { kid: string; body: Record<string, unknown> } {
  const kid = validateKid(params?.kid);
  const mode = params.mode;
  if (mode !== undefined && !(MLDSA_MODES as readonly string[]).includes(mode as string)) {
    throw new HemValidationError(`Invalid mode: must be one of ${MLDSA_MODES.join(', ')}`, { parameter: 'mode' });
  }
  const exact = mode === undefined ? undefined : MLDSA_MODE_MESSAGE_BYTES[mode];
  const msg = validateMessage(params.msg);
  if (exact !== undefined && msg.length !== exact) {
    throw new HemValidationError(`Invalid msg: mode ${mode as string} takes exactly ${exact} bytes (${mode === 'ML-DSA-mu' ? 'mu' : 'the digest'})`, { parameter: 'msg' });
  }
  const body: Record<string, unknown> = { kid, msg: bytesToBase64(msg) };
  // implements: REQ-API-019 — a present but empty ML-DSA context is 400 (OAS 12726-12732).
  const ctx = validateOptionalBytes(params.ctx, 'ctx', MAX_CONTEXT_BYTES);
  if (ctx !== undefined) {
    if (mode === 'ML-DSA-mu') throw new HemValidationError('Invalid ctx: not allowed with mode ML-DSA-mu, where the context is inside mu', { parameter: 'ctx' });
    body['ctx'] = bytesToBase64(ctx);
  }
  if (mode !== undefined) body['mode'] = mode;
  return { kid, body };
}

/** AES block size, in bytes: the CBC IV and the CBC ciphertext granularity; also the tag size of GCM and ChaCha20-Poly1305. */
export const AES_BLOCK_BYTES = 16;
/** Largest additional authenticated data of encrypt and decrypt, in bytes (OAS 12045-12052, 12124-12131). */
export const MAX_AAD_BYTES = 256;

/**
 * Cipher algorithms of {@link CryptoApi.encrypt} and {@link CryptoApi.decrypt}
 * (`CryptoCipherAlg`, OAS 11694-11709): AES-CBC with PKCS#7 padding, AES-GCM,
 * and ChaCha20-Poly1305 (RFC 8439, 256-bit key). The AES key size is the
 * first part of the name. Firmware 1.3.1 is built without ECB (400); the
 * 0.2.1 `AES*-ECB` entries are removed, see docs/MIGRATION-1.0.md.
 */
export const CIPHER_ALGORITHMS = Object.freeze([
  'AES128-CBC',
  'AES192-CBC',
  'AES256-CBC',
  'AES128-GCM',
  'AES192-GCM',
  'AES256-GCM',
  'CHACHA20-POLY1305',
] as const);

/** A cipher algorithm. */
export type CipherAlgorithm = (typeof CIPHER_ALGORITHMS)[number];

/** A cipher mode: CBC (not authenticated), or one of the two authenticated modes, which take AAD and return a tag. */
export type CipherMode = 'CBC' | 'GCM' | 'CHACHA20-POLY1305';

/** The IV (CBC, GCM) or nonce (ChaCha20-Poly1305) the device returns, in bytes (OAS 12073-12078). */
const CIPHER_IV_BYTES: Readonly<Record<CipherMode, number>> = { CBC: 16, GCM: 12, 'CHACHA20-POLY1305': 12 };
/** The IV lengths decrypt accepts: GCM also 16 bytes, for ciphertexts made before firmware 1.3.x (OAS 12108-12115). */
const DECRYPT_IV_BYTES: Readonly<Record<CipherMode, readonly number[]>> = { CBC: [16], GCM: [12, 16], 'CHACHA20-POLY1305': [12] };
/** The tag of the authenticated modes, in bytes (OAS 12079-12082, 12116-12123). */
const CIPHER_TAG_BYTES = 16;

function cipherMode(alg: unknown): CipherMode {
  if (!(CIPHER_ALGORITHMS as readonly string[]).includes(alg as string)) {
    throw new HemValidationError(`Invalid alg: must be one of ${CIPHER_ALGORITHMS.join(', ')}`, { parameter: 'alg' });
  }
  return alg === 'CHACHA20-POLY1305' ? alg : ((alg as string).slice(-3) as CipherMode);
}

const isAuthenticated = (mode: CipherMode): boolean => mode !== 'CBC';

/** Largest MAC a verify accepts, in bytes (the longest digest, SHA-512). */
export const MAX_MAC_BYTES = 64;
/** Largest signature context, in bytes (RFC 8032). */
export const MAX_CONTEXT_BYTES = 255;

/** Largest signature {@link CryptoApi.verify} accepts, in bytes (OAS 11977-11985). */
export const MAX_EXDSA_SIGNATURE_BYTES = 148;

/**
 * Signature algorithms of {@link CryptoApi.sign} and {@link CryptoApi.verify}
 * (OAS 11911-11927): the ECDSA variants for `SECP*` keys — `ECDSA` is the
 * prehashed one, whose message is the caller's digest — the Ed25519
 * variants for `ED25519`, the Ed448 variants for `ED448`.
 */
export const SIGNATURE_ALGORITHMS = Object.freeze([
  'SHA256WithECDSA',
  'SHA384WithECDSA',
  'SHA512WithECDSA',
  'ECDSA',
  'Ed25519',
  'Ed25519ph',
  'Ed25519ctx',
  'Ed448',
  'Ed448ph',
] as const);

/** A signature algorithm. */
export type SignatureAlgorithm = (typeof SIGNATURE_ALGORITHMS)[number];

/** The algorithms that take a context (RFC 8032 prehash and context variants). */
const CONTEXT_ALGORITHMS: readonly string[] = ['Ed25519ph', 'Ed25519ctx', 'Ed448', 'Ed448ph'];

/** The EdDSA algorithms: deterministic by construction, so `det` does not apply (OAS 11936-11941). */
const EDDSA_ALGORITHMS: readonly string[] = ['Ed25519', 'Ed25519ph', 'Ed25519ctx', 'Ed448', 'Ed448ph'];

/** Digest length of the prehashed `ECDSA` algorithm: 20..64 bytes, with `det` exactly 32, 48 or 64 (OAS 11902-11910). */
const ECDSA_DIGEST_MIN_BYTES = 20;
const ECDSA_DIGEST_MAX_BYTES = 64;
const ECDSA_DET_DIGEST_BYTES: readonly number[] = [32, 48, 64];

/** Key-encryption-key size of a wrap or unwrap. */
export type WrapAlgorithm = 'AES128' | 'AES192' | 'AES256';

const WRAP_ALGORITHMS: readonly string[] = ['AES128', 'AES192', 'AES256'];

/** Parameters of {@link CryptoApi.hmac}. */
export interface HmacParams {
  /** The peer public key; its presence selects the agreed-key mode (see {@link AgreedKeyParams}). */
  peer?: KeyPeer | undefined;
  /** Not used by HMAC, which keys with the raw ECDH secret: refused when given. Present so one helper validates every agreed-key operation. */
  hkdfCtx?: undefined;
  /** Not used by HMAC: refused when given, as `hkdfCtx`. */
  hkdfSalt?: undefined;
  /** Stored HMAC key (`SHA*` type); its type decides the hash. In the agreed-key mode, the stored ECDH private key. */
  kid: string;
  /** Message, 1 to 2048 bytes. */
  msg: Uint8Array;
  /** Hash algorithm; required in the agreed-key mode, refused with a stored key (its type decides). */
  alg?: HashAlgorithm | undefined;
}

/** Parameters of {@link CryptoApi.ecdh}. */
export interface EcdhParams {
  /** Stored ECDH private key (`ECDH`, `ECDH_RAW` or an `ED25519` key with `ECDH`). */
  kid: string;
  /** The peer public key: a stored key id, or raw bytes of at most 70 bytes in the length of the curve of `kid`. */
  peer: KeyPeer;
  /**
   * Digest to apply to the secret (one of {@link HASH_ALGORITHMS}). Without
   * one the raw secret is returned, which the device allows only with the
   * `raw_ecdh_enabled` policy or a key of mode `ECDH_RAW`. An `HKDF-*` name
   * is refused: use {@link CryptoApi.ecdhHkdf}.
   */
  alg?: HashAlgorithm | undefined;
}

/**
 * One derivation of {@link CryptoApi.ecdhHkdf}: HKDF (RFC 5869) over the
 * ECDH secret with this salt, info and output length. Every member is
 * optional; an empty object derives with no salt, an empty info and the
 * default length.
 */
export interface HkdfDerivation {
  /** HKDF salt, 1 to 128 bytes, sent as `hkdf_salt`. Omit for none; an empty value is refused. */
  salt?: Uint8Array | undefined;
  /**
   * HKDF info, 1 to 128 bytes, sent as `hkdf_ctx` and used as it is — the
   * device adds no label of its own. It may not start with the ASCII bytes
   * `encedo-`, which the device reserves (400). Omit for an empty info; an
   * empty value is refused.
   */
  info?: Uint8Array | undefined;
  /** Output length in bytes, an integer from 16 to 128, sent as `hkdf_len`. Omit for the hash length: 32, 48 or 64 bytes. */
  length?: number | undefined;
}

/** Parameters of {@link CryptoApi.ecdhHkdf}. */
export interface EcdhHkdfParams {
  /** Stored ECDH private key (`ECDH`, `ECDH_RAW` or an `ED25519` key with `ECDH`). */
  kid: string;
  /** The peer public key, as for {@link CryptoApi.ecdh}. */
  peer: KeyPeer;
  /** The HKDF hash (one of {@link ECDH_HKDF_ALGORITHMS}). */
  alg: EcdhHkdfAlgorithm;
  /** 1 to 8 derivations from the one agreement; the outputs come back in this order. */
  derivations: readonly HkdfDerivation[];
}

/** Parameters of {@link CryptoApi.wrap} and {@link CryptoApi.unwrap}. */
export interface WrapParams {
  /** The peer public key; its presence selects the agreed-key mode (see {@link AgreedKeyParams}). */
  peer?: KeyPeer | undefined;
  /** HKDF context, 1 to 128 bytes, not starting with `encedo-`; agreed-key mode only (see {@link AgreedKeyParams}). Omit for none; an empty value is refused. */
  hkdfCtx?: Uint8Array | undefined;
  /** HKDF salt, 1 to 128 bytes; agreed-key mode only. Omit for none; an empty value is refused. */
  hkdfSalt?: Uint8Array | undefined;
  /**
   * Stored AES key used as the key-encryption key; its size must be the KEK
   * size of `alg` (an `AES128` or `AES192` key needs `alg`). In the
   * agreed-key mode, the stored ECDH private key.
   */
  kid: string;
  /** Data to wrap (16 to 2048 bytes), or the wrapped blob to unwrap (24 to 2064 bytes); a multiple of 8 bytes. */
  msg: Uint8Array;
  /** Key-encryption-key size; the device defaults to `AES256`. In the agreed-key mode, the size of the derived KEK. */
  alg?: WrapAlgorithm | undefined;
  /** Alternative 8-byte initial value instead of the RFC 3394 default; unwrap needs the one wrap used. Omit for none; an empty value is refused. */
  iv?: Uint8Array | undefined;
}

/** Parameters of {@link CryptoApi.hmacVerify}. */
export interface HmacVerifyParams {
  /** The peer public key; its presence selects the agreed-key mode (see {@link AgreedKeyParams}). */
  peer?: KeyPeer | undefined;
  /** Not used by HMAC, which keys with the raw ECDH secret: refused when given. Present so one helper validates every agreed-key operation. */
  hkdfCtx?: undefined;
  /** Not used by HMAC: refused when given, as `hkdfCtx`. */
  hkdfSalt?: undefined;
  /** Stored HMAC key (`SHA*` type); its type decides the hash. In the agreed-key mode, the stored ECDH private key. */
  kid: string;
  /** Message, 1 to 2048 bytes. */
  msg: Uint8Array;
  /** The MAC to check, 1 to 64 bytes. */
  mac: Uint8Array;
  /** Hash algorithm; required in the agreed-key mode, refused with a stored key (its type decides). */
  alg?: HashAlgorithm | undefined;
}

/** Parameters of {@link CryptoApi.sign}. */
export interface SignParams {
  /** Stored private signing key: a `SECP*` key created with the `ExDSA` mode, `ED25519` or `ED448`. */
  kid: string;
  /**
   * Message, 1 to 2048 bytes; the device hashes it. With `ECDSA` it is the
   * caller's digest instead: 20 to 64 bytes, and with `det` exactly 32, 48
   * or 64 bytes.
   */
  msg: Uint8Array;
  /** Algorithm; it must match the key's curve. */
  alg: SignatureAlgorithm;
  /**
   * Context, 1 to 255 bytes; only with `Ed25519ph`, `Ed25519ctx` (required
   * there), `Ed448` and `Ed448ph`. Omit for none; an empty value is refused.
   */
  ctx?: Uint8Array | undefined;
  /**
   * `true` asks for deterministic ECDSA (RFC 6979 nonce): the same key and
   * message give the same signature. ECDSA algorithms only; refused with an
   * EdDSA algorithm, which is deterministic anyway. Omit or `false` for a
   * random nonce; only `true` is sent.
   */
  det?: boolean | undefined;
}

/** Parameters of {@link CryptoApi.verify}. */
export interface VerifyParams extends SignParams {
  /**
   * The signature to check, 1 to 148 bytes: raw `r || s` for ECDSA (exactly
   * twice the curve size; DER is refused by the device), raw for EdDSA.
   */
  sign: Uint8Array;
  /** Not a parameter of a verification: refused when given. */
  det?: undefined;
}

/** Parameters of {@link CryptoApi.encrypt}. */
export interface EncryptParams {
  /** The peer public key; its presence selects the agreed-key mode (see {@link AgreedKeyParams}). */
  peer?: KeyPeer | undefined;
  /** HKDF context, 1 to 128 bytes, not starting with `encedo-`; agreed-key mode only (see {@link AgreedKeyParams}). Omit for none; an empty value is refused. */
  hkdfCtx?: Uint8Array | undefined;
  /** HKDF salt, 1 to 128 bytes; agreed-key mode only. Omit for none; an empty value is refused. */
  hkdfSalt?: Uint8Array | undefined;
  /**
   * Stored AES key whose size is the key size of `alg` (`AES256` for
   * ChaCha20-Poly1305). In the agreed-key mode, the stored ECDH private key.
   */
  kid: string;
  /** Plaintext, 1 to 2048 bytes. */
  msg: Uint8Array;
  /** Key size and mode. */
  alg: CipherAlgorithm;
  /** Additional authenticated data, 1 to 256 bytes; GCM and ChaCha20-Poly1305 only. Omit for none; an empty value is refused. */
  aad?: Uint8Array | undefined;
}

/** Result of {@link CryptoApi.encrypt}: everything decryption needs besides the key. */
export interface EncryptResult {
  /** CBC: the padded length (the next multiple of 16 above the message); GCM and ChaCha20-Poly1305: the length of the message. */
  readonly ciphertext: Uint8Array;
  /** The IV the device generated: 16 bytes for CBC, 12 for GCM; the 12-byte nonce for ChaCha20-Poly1305. */
  readonly iv: Uint8Array;
  /** The 16-byte authentication tag; GCM and ChaCha20-Poly1305 only. */
  readonly tag?: Uint8Array;
}

/** Parameters of {@link CryptoApi.decrypt}. */
export interface DecryptParams {
  /** The peer public key; its presence selects the agreed-key mode (see {@link AgreedKeyParams}). */
  peer?: KeyPeer | undefined;
  /** HKDF context, 1 to 128 bytes, not starting with `encedo-`; agreed-key mode only; the one encryption used. Omit for none; an empty value is refused. */
  hkdfCtx?: Uint8Array | undefined;
  /** HKDF salt, 1 to 128 bytes; agreed-key mode only; the one encryption used. Omit for none; an empty value is refused. */
  hkdfSalt?: Uint8Array | undefined;
  /**
   * Stored AES key whose size is the key size of `alg` (`AES256` for
   * ChaCha20-Poly1305). In the agreed-key mode, the stored ECDH private key.
   */
  kid: string;
  /** Ciphertext, 1 to 2064 bytes; for CBC a multiple of 16 bytes. */
  msg: Uint8Array;
  /** Key size and mode, as used for encryption. */
  alg: CipherAlgorithm;
  /**
   * The IV or nonce returned by encryption: 16 bytes for CBC, 12 for GCM
   * (16 for a ciphertext made by firmware before 1.3.x), 12 for
   * ChaCha20-Poly1305.
   */
  iv: Uint8Array;
  /** The 16-byte authentication tag returned by encryption; required for GCM and ChaCha20-Poly1305, refused for CBC. An empty value is refused. */
  tag?: Uint8Array | undefined;
  /** The additional authenticated data given to encryption, 1 to 256 bytes; GCM and ChaCha20-Poly1305 only. Omit for none; an empty value is refused. */
  aad?: Uint8Array | undefined;
}

/** Add `aad` to a body when given, refusing it with CBC, which does not authenticate (a library rule; the device validates and ignores it, OAS 12045-12052). */
function addAad(body: Record<string, unknown>, aad: unknown, mode: CipherMode): void {
  if (aad === undefined) return;
  if (!isAuthenticated(mode)) throw new HemValidationError('Invalid aad: additional authenticated data applies to GCM and ChaCha20-Poly1305 only', { parameter: 'aad' });
  // implements: REQ-API-019 — a present but empty aad is 400 (OAS 12045-12051).
  body['aad'] = bytesToBase64(validateOptionalBytes(aad, 'aad', MAX_AAD_BYTES) as Uint8Array);
}

/** A reply field of an exact length: a wrong one is a protocol error, since decryption could not use it. */
function readExactBase64(spec: OperationSpec, r: ResponseObject, field: string, length: number, what: string): Uint8Array {
  const value = readBase64(spec, r, field);
  if (value.length !== length) throw new HemProtocolError(`${spec.name}: response field "${field}" is ${value.length} bytes; ${what} has ${length}`, { operation: spec.name });
  return value;
}

/**
 * Body of an ExDSA sign or verify, with every key-independent rule of
 * OAS 11888-12011 checked before sending: the algorithm list, the context
 * rules (`Ed25519ctx` requires one, OAS 11928-11935), the digest length of
 * the prehashed `ECDSA`, and `det` (sign only, ECDSA only, sent only as
 * `true`). The rules that need the key — curve fit, `ExDSA` flag, ECDSA
 * signature length — are the device's (400 after the key lookup).
 */
// implements: REQ-OPS-006, REQ-OPS-007
function signBody(params: SignParams, verify: boolean): { kid: string; body: Record<string, unknown> } {
  const kid = validateKid(params?.kid);
  const msg = validateMessage(params.msg);
  const alg = params.alg;
  if (!(SIGNATURE_ALGORITHMS as readonly string[]).includes(alg)) {
    throw new HemValidationError(`Invalid alg: must be one of ${SIGNATURE_ALGORITHMS.join(', ')}`, { parameter: 'alg' });
  }
  const body: Record<string, unknown> = { kid, msg: bytesToBase64(msg), alg };
  if (params.ctx !== undefined) {
    // implements: REQ-API-019 — a present but empty RFC 8032 context is 400 (OAS 11928-11935).
    const ctx = validateOptionalBytes(params.ctx, 'ctx', MAX_CONTEXT_BYTES) as Uint8Array;
    if (!CONTEXT_ALGORITHMS.includes(alg)) {
      throw new HemValidationError(`Invalid ctx: ${alg} takes no context; use ${CONTEXT_ALGORITHMS.join(', ')}`, { parameter: 'ctx' });
    }
    body['ctx'] = bytesToBase64(ctx);
  } else if (alg === 'Ed25519ctx') {
    // The device answers 400 after the key lookup (OAS 5816-5823, 5943-5951); the rule needs no key.
    throw new HemValidationError('Invalid ctx: Ed25519ctx requires a context of 1 to 255 bytes', { parameter: 'ctx' });
  }
  const det = params.det;
  if (verify) {
    if (det !== undefined) throw new HemValidationError('Invalid det: a verification takes no det; it applies to signing only', { parameter: 'det' });
  } else if (det !== undefined) {
    if (typeof det !== 'boolean') throw new HemValidationError('Invalid det: must be a boolean', { parameter: 'det' });
    if (det && EDDSA_ALGORITHMS.includes(alg)) {
      // OAS 11936-11941: ignored for EdDSA; refused here as a value the call cannot use (REQ-OPS-006).
      throw new HemValidationError(`Invalid det: ${alg} is deterministic already; det applies to the ECDSA algorithms only`, { parameter: 'det' });
    }
    if (det) body['det'] = true;
  }
  if (alg === 'ECDSA') {
    // The prehashed ECDSA takes the caller's digest (OAS 11902-11910); with det the length picks the RFC 6979 hash.
    if (det === true) {
      if (!ECDSA_DET_DIGEST_BYTES.includes(msg.length)) {
        throw new HemValidationError('Invalid msg: the ECDSA digest must be 32, 48 or 64 bytes with det', { parameter: 'msg' });
      }
    } else if (msg.length < ECDSA_DIGEST_MIN_BYTES || msg.length > ECDSA_DIGEST_MAX_BYTES) {
      throw new HemValidationError(`Invalid msg: the ECDSA digest must be ${ECDSA_DIGEST_MIN_BYTES} to ${ECDSA_DIGEST_MAX_BYTES} bytes`, { parameter: 'msg' });
    }
  }
  return { kid, body };
}

function requireNonEmptyBytes(value: unknown, parameter: string, max?: number): Uint8Array {
  if (!(value instanceof Uint8Array)) throw new HemValidationError(`Invalid ${parameter}: must be a Uint8Array`, { parameter });
  if (value.length === 0) throw new HemValidationError(`Invalid ${parameter}: must not be empty`, { parameter });
  if (max !== undefined && value.length > max) throw new HemValidationError(`Invalid ${parameter}: must be at most ${max} bytes`, { parameter });
  return value;
}

function wrapBody(kid: string, msg: Uint8Array, params: WrapParams): Record<string, unknown> {
  const body: Record<string, unknown> = { kid, msg: bytesToBase64(msg) };
  if (params.alg !== undefined) {
    if (!WRAP_ALGORITHMS.includes(params.alg)) throw new HemValidationError('Invalid alg: must be AES128, AES192 or AES256', { parameter: 'alg' });
    body['alg'] = params.alg;
  }
  if (params.iv !== undefined) {
    if (!(params.iv instanceof Uint8Array) || params.iv.length !== 8) throw new HemValidationError('Invalid iv: must be 8 bytes', { parameter: 'iv' });
    body['iv'] = bytesToBase64(params.iv);
  }
  addAgreedKey(body, params, true);
  return body;
}

/** Shortest input of a wrap, and shortest wrapped data of an unwrap (RFC 3394: two 64-bit blocks, plus one). */
const MIN_WRAP_INPUT_BYTES = 16;
const MIN_WRAPPED_BYTES = 24;

function requireMultipleOf8(msg: Uint8Array, parameter = 'msg'): void {
  if (msg.length % 8 !== 0) throw new HemValidationError(`Invalid ${parameter}: length must be a multiple of 8 bytes`, { parameter });
}

/** `client.crypto`: operations with stored keys. */
export interface CryptoApi {
  /**
   * HMAC of a message with a stored key. The key must be an HMAC key of a
   * `SHA2-*` or `SHA3-*` type, and its type decides the hash (`SHA2-256`
   * and `SHA3-256` give 32 bytes, and so on); no algorithm is sent, because
   * the device validates but ignores it for a stored key (OAS 5306-5309).
   *
   * Unlike the other crypto calls, this one reports every failure of the
   * operation as 406, `HemOperationFailedError` — an unknown key and a key
   * repository that is not ready included, never `HemNotFoundError`; so are
   * an `SHA1` (OTP seed), AES or asymmetric key and, in the agreed-key
   * mode, every key or ECDH failure (OAS 5348-5351, 5405-5410). The 406's
   * message names these readings: the stored-key ones without `peer`, the
   * agreed-key ones with it. A device that is busy, not initialised or in
   * the self-test failure state raises `HemDeviceStateError` (409).
   *
   * Agreed-key mode (M2): with `peer`, `kid` is a stored ECDH private key,
   * the raw ECDH secret with the peer is the HMAC key, and `alg` chooses
   * the hash (required). A raw peer key is at most 70 bytes (OAS
   * 11650-11660). The token scope is still that of `kid`.
   *
   * Device call: `POST /api/crypto/hmac/hash`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M1.
   */
  hmac(params: HmacParams, options?: CallOptions): Promise<Uint8Array>;

  /**
   * Check a MAC over a message with a stored key, on the device. The result
   * is the device's verdict, read fail-closed: `true` only for a 200 reply
   * with `"verified": true`, `false` for `"verified": false`; any other
   * reply raises — a 200 without a boolean `verified` is
   * `HemProtocolError`, and every error status raises its class, never
   * `false` (OAS 5443-5447).
   *
   * `false` does not always mean a wrong MAC: the device also answers it
   * for a MAC whose length is not the digest size, for an asymmetric key in
   * the stored-key mode, and in the agreed-key mode for every key or ECDH
   * failure, a missing `kid` or peer key included (OAS 5491-5494,
   * 11796-11806). With a stored key, an unknown key, a key repository that
   * is not ready, or a symmetric key that is not an HMAC key (AES, `SHA1`)
   * raises `HemNotFoundError` (404); a device that is busy, not initialised
   * or in the self-test failure state `HemDeviceStateError` (409,
   * OAS 5542-5550). In the stored-key mode the 404's message names these
   * readings. The agreed-key mode (`peer`, `alg`) is as for
   * {@link CryptoApi.hmac}.
   *
   * Device call: `POST /api/crypto/hmac/verify`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M2.
   */
  hmacVerify(params: HmacVerifyParams, options?: CallOptions): Promise<boolean>;

  /**
   * Sign a message with a stored private key. With the `SHA*WithECDSA` and
   * EdDSA algorithms the device hashes the message itself; with `ECDSA`
   * (prehashed, PKCS#11 `CKM_ECDSA` style) the message is the caller's
   * digest of 20 to 64 bytes (OAS 5742-5744, 11902-11910).
   *
   * The signature is raw, never DER (OAS 436, 11943-11953): ECDSA gives
   * IEEE P1363 `r || s`, each half zero-padded to the curve size — 64 bytes
   * for P-256 and secp256k1, 96 for P-384, 132 for P-521 — which Web Crypto
   * verifies without conversion; Ed25519 gives 64 bytes, Ed448 114.
   *
   * `det: true` asks for deterministic ECDSA (RFC 6979): signing the same
   * message with the same key gives the same bytes; with `ECDSA` the digest
   * must then be 32, 48 or 64 bytes. A context is sent only with
   * `Ed25519ph`, `Ed25519ctx`, `Ed448` and `Ed448ph`, and is required by
   * `Ed25519ctx` (OAS 11933-11935). These rules, the
   * digest length and `det` with an EdDSA algorithm are checked before
   * sending (`HemValidationError`).
   *
   * Statuses (OAS 5816-5842): a key that is not an asymmetric private key
   * with the `ExDSA` flag — a `SECP*` key created without the `ExDSA` mode,
   * a PQC key — or an algorithm that does not fit the key's curve raises
   * `HemBadRequestError` (400); an unknown key `HemNotFoundError` (404); a
   * failure inside the signing library `HemOperationFailedError` (406); a
   * busy or uninitialised device or a key repository that is not ready
   * `HemDeviceStateError` (409).
   *
   * Device call: `POST /api/crypto/exdsa/sign`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M2.
   */
  sign(params: SignParams, options?: CallOptions): Promise<Uint8Array>;

  /**
   * Check a signature over a message with a stored key, on the device. The
   * result is the device's verdict, read fail-closed: `true` only for a 200
   * reply with `"verified": true`, `false` for `"verified": false`; any
   * other reply raises — a 200 without a boolean `verified` is
   * `HemProtocolError`, and every error status raises its class, never
   * `false` (OAS 5870-5874).
   *
   * `false` covers an invalid or malformed signature, an EdDSA signature of
   * the wrong length, and any library error during the verification
   * (OAS 11977-11985, 12013-12021). An unknown key raises
   * `HemNotFoundError` (404); a key of the wrong type, an algorithm that
   * does not match the curve, or an ECDSA signature that is not exactly
   * twice the curve size `HemBadRequestError` (400); a busy or
   * uninitialised device or a key repository that is not ready
   * `HemDeviceStateError` (409, OAS 5943-5967); there is no 406.
   *
   * The key is a key pair or an imported public key with the `ExDSA` flag
   * (OAS 11963-11969). An ECDSA signature is raw `r || s` of exactly twice
   * the curve size (64, 96, 132 or 64 bytes for P-256, P-384, P-521,
   * secp256k1), as {@link CryptoApi.sign} and Web Crypto produce it; a
   * DER-encoded signature is refused by the device with 400
   * (`HemBadRequestError`). The curve is the key's, which the library does
   * not know, so that length is the device's check; a signature that is
   * empty or longer than 148 bytes is refused before sending. Same
   * algorithm, message and context rules as {@link CryptoApi.sign}; `det`
   * does not apply and is refused.
   *
   * Device call: `POST /api/crypto/exdsa/verify`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M2.
   */
  verify(params: VerifyParams, options?: CallOptions): Promise<boolean>;

  /**
   * Encrypt with a stored AES key in CBC, GCM or ChaCha20-Poly1305 mode.
   * The device generates the IV itself and returns it — 16 bytes for CBC,
   * 12 for GCM, a 12-byte nonce for ChaCha20-Poly1305 — and the
   * authenticated modes also return a 16-byte tag (OAS 5993-5999). CBC
   * input is padded by the device (PKCS#7) and is **not authenticated**: a
   * changed block that keeps a valid padding decrypts without an error. A
   * reply whose IV or tag does not have the length of the mode raises
   * `HemProtocolError`.
   *
   * The stored key's size must be the key size of `alg`, and
   * ChaCha20-Poly1305 needs an `AES256` key; otherwise the device answers
   * 400, `HemBadRequestError` (OAS 6000-6004, 6088-6096). An unknown key
   * raises `HemNotFoundError` (404); a library, key-derivation or peer
   * failure `HemOperationFailedError` (406, OAS 6109-6115); a busy or
   * uninitialised device or a key repository that is not ready
   * `HemDeviceStateError` (409).
   *
   * Agreed-key mode: with `peer`, `kid` is a stored ECDH private key and the
   * cipher key is derived on the device by HKDF-SHA512 from the ECDH secret,
   * with `hkdfSalt` as salt and the info `encedo-encrypt:v1:<alg in lower
   * case>:` followed by `hkdfCtx` (see {@link AgreedKeyParams}). Decrypt with
   * the same pair, context and salt. Ciphertexts made in this mode by
   * firmware 1.2.2 (HKDF-SHA256, `ctx`) do not decrypt on 1.3.1.
   *
   * Device call: `POST /api/crypto/cipher/encrypt`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M2.
   */
  encrypt(params: EncryptParams, options?: CallOptions): Promise<EncryptResult>;

  /**
   * Decrypt with a stored AES key in CBC, GCM or ChaCha20-Poly1305 mode,
   * taking back the IV, tag and AAD that {@link CryptoApi.encrypt} used.
   * The ciphertext is 1 to 2064 bytes, for CBC a multiple of 16; the IV is
   * required (CBC 16 bytes, GCM 12 — or 16 for a ciphertext made by firmware
   * before 1.3.x — ChaCha20-Poly1305 12), the tag for GCM and
   * ChaCha20-Poly1305 (OAS 12098-12131). CBC padding is checked and removed
   * by the device; CBC is **not authenticated**, so a changed block that
   * keeps a valid padding decrypts with success (OAS 6151-6156).
   *
   * A failed authentication (wrong key, IV, tag, AAD or changed data), a bad
   * CBC padding or a key-derivation or peer failure raises
   * `HemOperationFailedError` (406, OAS 6257-6264); a stored key of another
   * size than `alg` `HemBadRequestError` (400); an unknown key
   * `HemNotFoundError` (404); a busy or uninitialised device
   * `HemDeviceStateError` (409). The agreed-key mode (`peer`, `hkdfCtx`,
   * `hkdfSalt`) is as for {@link CryptoApi.encrypt}; ciphertexts made in it
   * by firmware 1.2.2 do not decrypt on 1.3.1.
   *
   * Device call: `POST /api/crypto/cipher/decrypt`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M2.
   */
  decrypt(params: DecryptParams, options?: CallOptions): Promise<Uint8Array>;

  /**
   * Wrap key material with a stored AES key (RFC 3394 key wrap). The input
   * must be 16 to 2048 bytes and a multiple of 8; the result is 8 bytes
   * longer. The stored key's size must be the KEK size of `alg`, which
   * defaults to `AES256`: an `AES128` or `AES192` key needs `alg` sent, and
   * the device answers 400 otherwise, `HemBadRequestError` (OAS 497-499,
   * 6306-6309). An unknown key raises `HemNotFoundError` (404,
   * OAS 6398-6400); a failed wrap or key derivation
   * `HemOperationFailedError` (406, OAS 6401-6407).
   *
   * Agreed-key mode: with `peer`, `kid` is a stored ECDH private key and the
   * key-encryption key is derived on the device by HKDF-SHA512 from the ECDH
   * secret, with `hkdfSalt` as salt and the info `encedo-wrap:v1:aes<bits>:`
   * followed by `hkdfCtx`, of the KEK size of `alg` (OAS 6313-6314). Blobs
   * wrapped in this mode by firmware 1.2.2 or 1.3.0 do not unwrap on 1.3.1.
   *
   * Device call: `POST /api/crypto/cipher/wrap`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M1.
   */
  wrap(params: WrapParams, options?: CallOptions): Promise<Uint8Array>;

  /**
   * Unwrap key material wrapped by {@link CryptoApi.wrap} (RFC 3394). The
   * input must be 24 to 2064 bytes and a multiple of 8; the result is 8
   * bytes shorter. The KEK size rule of {@link CryptoApi.wrap} applies. A
   * failed integrity check — wrong key, `alg`, `iv` or HKDF inputs, or
   * altered data — raises `HemOperationFailedError` (406, OAS 6541-6547); an
   * unknown key `HemNotFoundError` (404, OAS 6538-6540). The agreed-key mode
   * (`peer`, `hkdfCtx`, `hkdfSalt`) is as for {@link CryptoApi.wrap}.
   *
   * Device call: `POST /api/crypto/cipher/unwrap`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M1.
   */
  unwrap(params: WrapParams, options?: CallOptions): Promise<Uint8Array>;

  /**
   * ECDH shared secret between a stored private key and a peer public key
   * (a stored key id or raw bytes). Curves: P-256, P-384, P-521, secp256k1,
   * X25519, X448, and an `ED25519` key with the `ECDH` mode, which the
   * device converts to X25519 (OAS 6582-6588). A raw peer is at most 70
   * bytes in the form of the curve of `kid`: compressed X9.63 for `SECP*`
   * (33, 49 or 67 bytes), the little-endian u-coordinate for X25519 (32)
   * and X448 (56) (OAS 11650-11660). A `SECP*` private key or stored peer
   * needs the `ECDH` mode, which `keys.create`, `keys.import` and
   * `keys.derive` apply unless told otherwise.
   *
   * With `alg` (a hash name) the device returns the digest of the full
   * secret: 32, 48 or 64 bytes. Without `alg` it returns the raw secret at
   * full length — 32 bytes for P-256, secp256k1 and X25519, 48 for P-384,
   * 66 for P-521, 56 for X448 (OAS 12352-12356) — but only when it was
   * provisioned with the policy `raw_ecdh_enabled` or `kid` has the
   * `ECDH_RAW` flag (mode `ECDH_RAW` or `ECDH_RAW,ExDSA` at creation);
   * otherwise it answers 403 after the agreement, the secret wiped
   * (OAS 474-477, 6590-6599), raised as `HemForbiddenError` whose message
   * names both remedies. A digest, or the outputs of
   * {@link CryptoApi.ecdhHkdf}, need neither. Firmware 1.2.2 returned
   * every raw secret, truncated to 32 bytes.
   *
   * Errors (OAS 6685-6715): `HemBadRequestError` (400) for a `kid` that is
   * not an ECDH private key, a stored peer without `ECDH` or of another
   * curve, a raw peer of the wrong length or not a valid point (also a
   * low-order X25519 / X448 point); `HemNotFoundError` (404) for an unknown
   * `kid` and every failed lookup of a stored peer; `HemForbiddenError`
   * (403) also for a token without the scope; `HemOperationFailedError`
   * (406) only when the computation fails; `HemDeviceStateError` (409) for a
   * busy or uninitialised device. An `HKDF-*` `alg` is refused before
   * sending: use {@link CryptoApi.ecdhHkdf}.
   *
   * Device call: `POST /api/crypto/ecdh`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M2.
   */
  ecdh(params: EcdhParams, options?: CallOptions): Promise<Uint8Array>;

  /**
   * ECDH followed by HKDF on the device: one agreement between a stored
   * private key and a peer public key (as for {@link CryptoApi.ecdh}), then
   * for each of 1 to 8 derivations the output of HKDF (RFC 5869) with the
   * hash of `alg`, the secret as input key material, the derivation's salt
   * (none when omitted), its info as it is (no label added; empty when
   * omitted) and its length (16 to 128 bytes; 32, 48 or 64 by the hash when
   * omitted) (OAS 12250-12274, 12304-12346). The outputs come back in the
   * order of `derivations`; the secret itself never leaves the device, so
   * neither the `raw_ecdh_enabled` policy nor an `ECDH_RAW` key is needed
   * (OAS 6590-6599). Anyone holding the secret computes the same outputs
   * with a standard HKDF.
   *
   * The request always carries the derivations as `hkdf_args`, also for
   * one; the device validates all of them before it derives anything. The
   * library checks the algorithm, the number of derivations, each salt and
   * info (1 to 128 bytes, info not starting with `encedo-`) and each length
   * before sending, and the reply after: exactly one output per derivation,
   * each of its length, or `HemProtocolError` carrying none of them. The
   * errors of the peer and the key are those of {@link CryptoApi.ecdh};
   * `HemOperationFailedError` (406) also for a failed HKDF.
   *
   * Device call: `POST /api/crypto/ecdh` with `hkdf_args`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M4.
   */
  ecdhHkdf(params: EcdhHkdfParams, options?: CallOptions): Promise<Uint8Array[]>;

  /**
   * Random bytes from the device: `length` bytes, 1 to 8192, or 32 when
   * `length` is omitted. They come from the device's Hash_DRBG seeded from
   * its TRNG, never raw TRNG output (OAS 6879-6880, 12419-12428). One call
   * is one request: a length above 8192 is refused, not split. A reply that
   * does not decode to the requested length raises `HemProtocolError`
   * carrying none of the bytes; the device writes no audit entry.
   *
   * No key and no scope: on an initialised device any valid token is sent
   * — the most recently obtained cached one, or with an empty cache a new
   * token for `keymgmt:list`; a master token is accepted too. On a device
   * that is not initialised the request goes without a token and no login
   * is attempted (OAS 250-257, 6886-6889). A device in the self-test
   * failure state, or busy with a software install or the disk format,
   * raises `HemDeviceStateError` (409); "not initialised" is not a 409 here
   * (OAS 6919-6923).
   *
   * Device call: `GET /api/crypto/random` without `length`, else
   * `GET /api/crypto/random/<length>`. HTTPS only.
   *
   * @remarks Token scope: any valid token (none on a device that is not initialised). Introduced in M4.
   */
  random(length?: number, options?: CallOptions): Promise<Uint8Array>;

  /**
   * Key material derived from a stored HMAC key, returned to the caller:
   * `length` bytes (16 to 128) by HKDF (RFC 5869, the key as input key
   * material, `salt` and `info`) or by the NIST SP 800-108r1 KDF in counter
   * mode with an HMAC PRF, K(i) = HMAC(key, [i]32 || info || [L]32) with
   * L = length × 8, 32-bit big-endian (OAS 6741-6750, 12377-12385). The PRF
   * hash is the key type's: the key must be an HMAC `SHA2-256`, `SHA2-384`
   * or `SHA2-512` key. To keep the result inside the device as a new key
   * use `keys.derive` instead.
   *
   * Checked before sending (`HemValidationError`): the algorithm, the
   * length, `salt` and `info` (1 to 128 bytes each), a salt with
   * `SP800-108`, and an info starting with the ASCII bytes `encedo-`. A
   * reply whose output is not `length` bytes raises `HemProtocolError`
   * carrying none of it.
   *
   * Errors (OAS 6822-6850): `HemBadRequestError` (400) for a key that is not
   * an HMAC SHA2 key (a `SHA3-*` or `SHA1` key included); `HemNotFoundError`
   * (404) for an unknown key; `HemOperationFailedError` (406) when the KDF
   * fails (the output is zeroed); `HemDeviceStateError` (409) for a busy or
   * uninitialised device or a key repository that is not ready. The 400's
   * message names the key-type reading, and a request the device refused as
   * malformed (the fields are checked before sending).
   *
   * Device call: `POST /api/crypto/kdf`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M4.
   */
  kdf(params: KdfParams, options?: CallOptions): Promise<Uint8Array>;

  /**
   * A HOTP (RFC 4226) or TOTP (RFC 6238) code computed on the device from a
   * stored `SHA1` key, whose 20-byte seed never leaves it, and the step it
   * used: the HOTP `counter`, or the TOTP step T = floor(`time` /
   * `period`) (OAS 5578-5583). Without `time` a TOTP code uses the device
   * clock; when that clock is not set the device answers 409, raised as
   * `HemDeviceStateError` whose message names the unset clock — run
   * `system.checkin()` or pass `time`.
   *
   * Checked before sending (`HemValidationError`): the mode, `digits` (6 or
   * 8), `period` (15 to 300, TOTP only), `time` (TOTP only) and `counter`
   * (HOTP only, required) as integers from 0 to 2^53 - 1. The reply is
   * checked too: a code that is not exactly `digits` decimal digits, or a
   * step other than the counter (HOTP) or floor(`time` / `period`) (TOTP
   * with `time`), raises `HemProtocolError` that does not carry the code.
   *
   * Errors (OAS 5682-5713): `HemBadRequestError` (400) for a key that is
   * not a `SHA1` key; `HemNotFoundError` (404) for an unknown key;
   * `HemOperationFailedError` (406) when the HMAC fails;
   * `HemDeviceStateError` (409) for a busy or uninitialised device, a key
   * repository that is not ready, or the unset clock. The 400's message
   * names the key-type reading. A master token is refused (403).
   *
   * Device call: `POST /api/crypto/hmac/otp` without `code`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M4.
   */
  otpGenerate(params: OtpParams, options?: CallOptions): Promise<OtpCode>;

  /**
   * Check a HOTP or TOTP code on the device, inside a window: TOTP checks
   * the steps T - `window` (not below 0) to T + `window`, HOTP the counters
   * `counter` to `counter + window` (look-ahead); `window` defaults to 1 on
   * the device (OAS 11859-11866). The result is the device's verdict, read
   * fail-closed: `verified` is `true` only for a 200 reply with
   * `"verified": true`, which must carry the matching step inside the
   * window, and `false` for `"verified": false`; any other reply raises — a
   * 200 without a boolean `verified`, or a `true` without a step or with a
   * step outside the window, is `HemProtocolError`, and every error status
   * raises its class, never `false`.
   *
   * **Replays are the caller's to refuse.** The device keeps no replay
   * state: the same code verifies again. Keep the last accepted `step` per
   * key and refuse a step that is not larger; for HOTP, continue from the
   * returned counter + 1 (OAS 5578-5583, 11880-11886). The library stores
   * nothing.
   *
   * The request rules of {@link CryptoApi.otpGenerate} apply, plus `code`
   * (exactly `digits` decimal digits) and `window` (an integer from 0 to
   * 10), checked before sending; so do its errors, the 409 of an unset
   * device clock included.
   *
   * Device call: `POST /api/crypto/hmac/otp` with `code`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M4.
   */
  otpVerify(params: OtpVerifyParams, options?: CallOptions): Promise<OtpVerification>;

  /**
   * ML-KEM encapsulation (FIPS 203) to a stored ML-KEM key: returns a fresh
   * 32-byte shared secret and the ciphertext (768, 1088 or 1568 bytes for
   * ML-KEM-512, -768 and -1024) that lets the key's holder recover it with
   * {@link CryptoApi.mlkemDecaps}. Any ML-KEM key with a public part is
   * accepted: a key pair made by `keys.create`, a public key stored by
   * `keys.import` (encapsulating to someone else's key), and a key of mode
   * `HPKE` (OAS 7021-7025).
   *
   * The reply is checked before it is returned: a parameter-set name other
   * than `MLKEM512`, `MLKEM768` or `MLKEM1024`, a secret that is not 32
   * bytes or a ciphertext of the wrong size for the name raises
   * `HemProtocolError`, which never carries the secret. A key that is not
   * an ML-KEM key with a public part raises `HemBadRequestError` (400), an
   * unknown key `HemNotFoundError` (404), a failure of the encapsulation
   * itself `HemOperationFailedError` (406), and a busy or uninitialised
   * device or a key repository that is not ready `HemDeviceStateError`
   * (409) (OAS 7069-7082).
   *
   * Device call: `POST /api/crypto/pqc/mlkem/encaps`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M2.
   */
  mlkemEncaps(params: MlkemEncapsParams, options?: CallOptions): Promise<MlkemEncapsulation>;

  /**
   * ML-KEM decapsulation: the parameter-set name and the 32-byte shared
   * secret for a ciphertext and a stored ML-KEM private key. Changed in
   * 1.0.0: 0.2.1 returned the bare secret (see docs/MIGRATION-1.0.md).
   *
   * The key must be an ML-KEM private key made in the device; an imported
   * public key, a key of another family and a key of mode `HPKE` (whose
   * secret is reserved to HPKE open) raise `HemBadRequestError` (400). The
   * ciphertext must be exactly the size of the key's parameter set: a length
   * that is none of 768, 1088 or 1568 bytes is refused before sending, and a
   * valid length that is not the key's raises `HemBadRequestError` (400)
   * (OAS 7103-7111, 7145-7151). **Implicit rejection** (FIPS 203): a
   * correctly sized but tampered or wrong ciphertext still succeeds, with
   * an unrelated pseudorandom secret, so authenticate what you derive from
   * the secret (OAS 7108-7111). An unknown key raises `HemNotFoundError`
   * (404), a failure of the decapsulation call `HemOperationFailedError`
   * (406), a busy device or a repository that is not ready
   * `HemDeviceStateError` (409).
   *
   * The reply's `alg` must name the parameter set of the ciphertext's size
   * and the secret must be 32 bytes; otherwise `HemProtocolError`, which
   * never carries the secret.
   *
   * Device call: `POST /api/crypto/pqc/mlkem/decaps`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M2.
   */
  mlkemDecaps(params: MlkemDecapsParams, options?: CallOptions): Promise<MlkemDecapsulation>;

  /**
   * X-Wing encapsulation (draft-connolly-cfrg-xwing-kem: ML-KEM-768
   * combined with X25519) to two stored keys: `kid`, an `MLKEM768` key with
   * a public part, and `extKid`, a `CURVE25519` key with the `ECDH` flag
   * (modes `ECDH` and `ECDH_RAW`); both may be public-only, to encapsulate
   * to someone else's X-Wing key (OAS 7190-7195). Returns `alg` `X-Wing`,
   * a 32-byte shared secret and the 1120-byte ciphertext `ct_M || ct_X`
   * that {@link CryptoApi.xwingDecaps} turns back into the secret. The
   * X-Wing public key is `pk_M || pk_X` ({@link XWING_PUBLIC_KEY_BYTES},
   * 1216 bytes), which you assemble from `keys.get` of the two keys
   * (OAS 7176-7178).
   *
   * The call obtains one token holding both scopes (one login, or one
   * approval in mobile mode). Equal key ids are refused before sending: a
   * token request may not repeat a scope value (OAS 264-268). A reply whose
   * `alg` is not `X-Wing`, whose secret is not 32 bytes or whose ciphertext
   * is not 1120 bytes raises `HemProtocolError`, which never carries the
   * secret. Another ML-KEM size, an `ED25519` key or an X25519 key of mode
   * `HPKE` raises `HemBadRequestError` (400), a token without both scopes or
   * of role `M` `HemForbiddenError` (403), either key unknown
   * `HemNotFoundError` (404), a failure of ML-KEM, X25519 or the combiner
   * `HemOperationFailedError` (406), a device state `HemDeviceStateError`
   * (409) (OAS 7232-7245).
   *
   * Device call: `POST /api/crypto/pqc/xwing/encaps`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>` and `keymgmt:use:<ext_kid>` (one token holding both). Introduced in M4.
   */
  xwingEncaps(params: XwingEncapsParams, options?: CallOptions): Promise<MlkemEncapsulation>;

  /**
   * X-Wing decapsulation: `alg` `X-Wing` and the 32-byte shared secret for
   * a 1120-byte ciphertext, with `kid` an `MLKEM768` private key made in
   * the device and `extKid` a `CURVE25519` private key with the `ECDH` flag
   * (OAS 7267-7270). Public-only keys, other types and keys of mode `HPKE`
   * raise `HemBadRequestError` (400). A ciphertext that is not exactly 1120
   * bytes, or equal key ids, are refused before sending. As with ML-KEM, a
   * correctly sized but changed `ct_M` succeeds with an unrelated secret
   * (implicit rejection, OAS 7272-7273), while an X25519 part that is a
   * low-order point raises `HemOperationFailedError` (406, OAS 7319-7320).
   * Either key unknown raises `HemNotFoundError` (404), a token without
   * both scopes or of role `M` `HemForbiddenError` (403), a device state
   * `HemDeviceStateError` (409). A reply whose `alg` is not `X-Wing` or
   * whose secret is not 32 bytes raises `HemProtocolError`, which never
   * carries the secret.
   *
   * Device call: `POST /api/crypto/pqc/xwing/decaps`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>` and `keymgmt:use:<ext_kid>` (one token holding both). Introduced in M4.
   */
  xwingDecaps(params: XwingDecapsParams, options?: CallOptions): Promise<MlkemDecapsulation>;

  /**
   * HPKE seal (RFC 9180, Base mode, single shot): encrypts `msg` (1 to 2048
   * bytes) to one recipient, so that it opens in any RFC 9180
   * implementation with the same suite (OAS 7339-7345). The recipient is
   * exactly one of:
   *
   * - `kid`: a key stored in the HEM — `SECP256R1`, `SECP384R1`,
   *   `SECP521R1`, `CURVE25519`, `CURVE448`, `MLKEM512`, `MLKEM768` or
   *   `MLKEM1024`, its KEM taken from the type. A public key stored by
   *   `keys.import` needs no flag; a key pair must have been created or
   *   derived with mode `HPKE`, otherwise 403 (OAS 7376-7380).
   * - `kid` with `extKid`: an X-Wing recipient, an `MLKEM768` key and a
   *   `CURVE25519` key (KEM `X-Wing`); one token holds both scopes.
   * - `pubkey` with `kem`: a recipient outside the HEM, its HPKE serialized
   *   public key of the KEM's size ({@link HPKE_KEM_PARAMETERS}; NIST curves
   *   also compressed). No HEM key is used, so any valid token serves
   *   (OAS 7381-7386).
   *
   * `kdf` and `aead` default to the KEM's ({@link HPKE_KEM_PARAMETERS});
   * `info` (1 to 128 bytes) is the key-schedule info as it is, `aad` (1 to
   * 256 bytes) the associated data. Both or neither recipient form, `extKid`
   * without `kid` or equal to it, `kem` missing with `pubkey` or given with
   * `kid`, an unknown name, a `pubkey` not of the KEM's size and an empty or
   * oversized message, info or AAD are refused before sending.
   *
   * The reply is checked: `mode` `base`, `suite` the ids
   * `kkkk-dddd-aaaa` of the reported KEM, KDF and AEAD, which must be those
   * of the request where it named or implied them, `enc` of the KEM's
   * `encBytes` and the ciphertext the message length + 16; otherwise
   * `HemProtocolError`.
   *
   * A field error, a stored key that is no HPKE KEM type (secp256k1,
   * Edwards, ML-DSA, symmetric) or has no public part, or an X-Wing pair of
   * other types raises `HemBadRequestError` (400). `HemForbiddenError`
   * (403) has two causes for a stored recipient — a token without the key
   * scope (or of role `M`), or a key pair without the `HPKE` mode flag —
   * and the message names both; a `pubkey` seal refuses a token of role
   * `M`. An unknown key raises `HemNotFoundError` (404), a failed
   * encapsulation (a `pubkey` that is not a valid point, a low-order X25519
   * or X448 key, an ML-KEM key that does not decode)
   * `HemOperationFailedError` (406), a device state `HemDeviceStateError`
   * (409) (OAS 7450-7477).
   *
   * Device call: `POST /api/crypto/hpke/seal`. HTTPS only.
   *
   * @remarks Token scope: any valid token for `pubkey`, `keymgmt:use:<kid>` for `kid`, `keymgmt:use:<kid>` and `keymgmt:use:<ext_kid>` for `extKid` (one token holding both). Introduced in M4.
   */
  hpkeSeal(params: HpkeSealParams, options?: CallOptions): Promise<HpkeSealed>;

  /**
   * HPKE open (RFC 9180, Base mode, single shot): the plaintext of a message
   * sealed to a key of the HEM, by {@link CryptoApi.hpkeSeal} or any RFC 9180
   * implementation with the same suite (OAS 7494-7505). `kid` (with
   * `extKid` for X-Wing: `MLKEM768` and `CURVE25519`) must be private keys
   * created or derived with mode `HPKE`; `kdf`, `aead`, `info` and `aad`
   * must be the values of the seal. `pubkey` and `kem` are seal parameters
   * and are refused here, as are an `enc` that is empty or longer than 1568
   * bytes, a `ct` shorter than 17 or longer than 2064 bytes, an empty or
   * oversized info or AAD, `extKid` equal to `kid` and an unknown name.
   *
   * `HemOperationFailedError` (406) means the message did not
   * authenticate: `ct`, `info`, `aad`, `kdf`, `aead` or the key differ from
   * the sealing side, or a DHKEM `enc` is not a valid or is a low-order
   * point; ML-KEM and X-Wing use implicit rejection, so a changed `enc`
   * fails here as well (OAS 7569-7577). `HemForbiddenError` (403) has two
   * causes — a token without the key scope (or of role `M`), or a private
   * key without the `HPKE` mode flag — and the message names both. A
   * public-only key, a type that is no HPKE KEM, an X-Wing pair of other
   * types or an `enc` that is not the KEM's `encBytes` raises
   * `HemBadRequestError` (400), an unknown key `HemNotFoundError` (404), a
   * device state `HemDeviceStateError` (409) (OAS 7553-7578).
   *
   * The reply is checked like a seal's suite, and the plaintext must be
   * `ct` − 16 bytes; otherwise `HemProtocolError`, which never carries the
   * plaintext.
   *
   * Device call: `POST /api/crypto/hpke/open`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>` for `kid`, `keymgmt:use:<kid>` and `keymgmt:use:<ext_kid>` for `extKid` (one token holding both). Introduced in M4.
   */
  hpkeOpen(params: HpkeOpenParams, options?: CallOptions): Promise<HpkeOpened>;

  /**
   * ML-DSA signature (FIPS 204, hedged: fresh device randomness each time)
   * with a stored ML-DSA private key made in the device: 2420, 3309 or 4627
   * bytes for ML-DSA-44, -65 and -87. `mode` selects pure ML-DSA (the
   * default), HashML-DSA over the caller's SHA-256, -384 or -512 digest, or
   * external mu for messages longer than 2048 bytes ({@link MLDSA_MODES});
   * it is sent only when given. An unknown mode, a `msg` that does not fit
   * the mode and a context with `ML-DSA-mu` are refused before sending. An
   * optional context of 1 to 255 bytes must be presented again at
   * verification.
   *
   * **The ML-DSA lock.** The device runs one ML-DSA operation at a time and
   * waits up to 30 s for that lock (OAS 7616-7623): not obtained at the
   * signing step, the call raises `HemDeviceStateError` (409); not
   * obtained while a seed-format key is regenerated, `HemNotFoundError`
   * (404). The 30 s wait equals the default request timeout, so under
   * concurrent ML-DSA use a waiting call may time out (`HemTimeoutError`)
   * before the device answers: pass a longer `timeoutMs` in `options`, at
   * least 65 s.
   *
   * A field, mode or key error (a public-key-only record, another family)
   * raises `HemBadRequestError` (400), an unknown key `HemNotFoundError`
   * (404), a signing failure `HemOperationFailedError` (406), a busy device
   * or the lock `HemDeviceStateError` (409) (OAS 7673-7694). A reply whose
   * `alg` is not `MLDSA44`, `MLDSA65` or `MLDSA87`, or whose signature is
   * not the size of `alg`, raises `HemProtocolError`.
   *
   * Device call: `POST /api/crypto/pqc/mldsa/sign`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M2.
   */
  mldsaSign(params: MldsaSignParams, options?: CallOptions): Promise<MldsaSignature>;

  /**
   * Check an ML-DSA signature with a stored ML-DSA key, on the device. Any
   * ML-DSA key with a public part verifies, a public key stored by
   * `keys.import` included (signatures made elsewhere, OAS 7715-7717).
   * `mode`, `msg` and `ctx` follow {@link CryptoApi.mldsaSign} and must be
   * those of the signing: a HashML-DSA signature verifies only in its mode,
   * and an `ML-DSA-mu` signature verifies as a pure signature of the
   * message or in `ML-DSA-mu` from mu. The result is the device's verdict,
   * read fail-closed: `true` only for a 200 reply with `"verified": true`,
   * `false` for `"verified": false`; any other reply raises — a 200 without
   * a boolean `verified` is `HemProtocolError`, and every error status
   * raises its class, never `false` (OAS 7722-7728).
   *
   * `false` does not always mean a bad signature: the device also answers
   * it for a signature that is not the size of the key's parameter set and
   * for every internal failure of the verification, out of memory included
   * (OAS 7722-7728, 12771-12777). A busy ML-DSA engine (the device-wide
   * lock not obtained within 30 s) raises `HemDeviceStateError` (409,
   * OAS 502, 7729-7730), as does a busy or uninitialised device or a key
   * repository that is not ready; the 30 s wait equals the default request
   * timeout, so pass a longer `timeoutMs` (at least 65 s) under concurrent
   * ML-DSA use. An unknown key raises `HemNotFoundError` (404), a key that
   * is not an ML-DSA key with a public part `HemBadRequestError` (400). The
   * request must fit the 7300-byte body limit: an ML-DSA-87 signature
   * leaves room for roughly 800 message bytes (OAS 7732-7734); for a longer
   * message verify its digest in a `HashML-DSA-*` mode or its mu in
   * `ML-DSA-mu`.
   *
   * Device call: `POST /api/crypto/pqc/mldsa/verify`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>`. Introduced in M2.
   */
  mldsaVerify(params: MldsaVerifyParams, options?: CallOptions): Promise<boolean>;
}

/** @internal Implementation of {@link CryptoApi}. */
export class CryptoApiImpl implements CryptoApi {
  readonly #context: BindingContext;

  /** @internal */
  constructor(context: BindingContext) {
    this.#context = context;
  }

  // implements: REQ-OPS-001
  async hmac(params: HmacParams, options?: CallOptions): Promise<Uint8Array> {
    const kid = validateKid(params?.kid);
    const msg = validateMessage(params.msg);
    const body: Record<string, unknown> = { kid, msg: bytesToBase64(msg) };
    addHmacMode(body, params);
    let r: ResponseObject;
    try {
      r = await invoke(this.#context, CRYPTO_HMAC, { params: { kid }, body }, options);
    } catch (error) {
      // implements: REQ-OPS-001, REQ-OPS-015, REQ-API-002 — every failure of this route is 406 (OAS 5348-5351, 5405-5410);
      // a 406 of the login this call ran keeps its own message.
      if (error instanceof HemOperationFailedError && error.status === 406 && error.operation === CRYPTO_HMAC.name) {
        throw copyError(error, {}, `${error.message}: ${params.peer === undefined ? HMAC_406 : HMAC_406_AGREED}`);
      }
      throw error;
    }
    return readBase64(CRYPTO_HMAC, r, 'mac');
  }

  // implements: REQ-OPS-005
  async hmacVerify(params: HmacVerifyParams, options?: CallOptions): Promise<boolean> {
    const kid = validateKid(params?.kid);
    const msg = validateMessage(params.msg);
    const mac = requireNonEmptyBytes(params.mac, 'mac', MAX_MAC_BYTES);
    const body: Record<string, unknown> = { kid, msg: bytesToBase64(msg), mac: bytesToBase64(mac) };
    addHmacMode(body, params);
    try {
      return (await invokeVerify(this.#context, CRYPTO_HMAC_VERIFY, { params: { kid }, body }, options)).verified;
    } catch (error) {
      // implements: REQ-OPS-005, REQ-API-002 — the key readings of the 404 hold in the stored-key mode only; with a peer every key
      // failure is false, so a 404 is the route (OAS 5491-5494, 5542-5546). A 404 of the login this call ran keeps its own message.
      if (params.peer === undefined && error instanceof HemNotFoundError && error.status === 404 && error.operation === CRYPTO_HMAC_VERIFY.name) {
        throw copyError(error, {}, `${error.message}: ${HMAC_VERIFY_404}`);
      }
      throw error;
    }
  }

  // implements: REQ-OPS-006
  async sign(params: SignParams, options?: CallOptions): Promise<Uint8Array> {
    const { kid, body } = signBody(params, false);
    const r = await invoke(this.#context, CRYPTO_SIGN, { params: { kid }, body }, options);
    return readBase64(CRYPTO_SIGN, r, 'sign');
  }

  // implements: REQ-OPS-007
  async verify(params: VerifyParams, options?: CallOptions): Promise<boolean> {
    const { kid, body } = signBody(params, true);
    body['sign'] = bytesToBase64(requireNonEmptyBytes(params.sign, 'sign', MAX_EXDSA_SIGNATURE_BYTES));
    return (await invokeVerify(this.#context, CRYPTO_VERIFY, { params: { kid }, body }, options)).verified;
  }

  // implements: REQ-OPS-008, REQ-OPS-015
  async encrypt(params: EncryptParams, options?: CallOptions): Promise<EncryptResult> {
    const kid = validateKid(params?.kid);
    const msg = validateMessage(params.msg);
    const mode = cipherMode(params.alg);
    const body: Record<string, unknown> = { kid, msg: bytesToBase64(msg), alg: params.alg };
    addAad(body, params.aad, mode);
    addAgreedKey(body, params, true);
    const spec = CRYPTO_ENCRYPT;
    const r = await invoke(this.#context, spec, { params: { kid }, body }, options);
    const ciphertext = readBase64(spec, r, 'ciphertext');
    // The reply is checked against the mode (OAS 12062-12082): an IV or tag that decrypt could not take is a protocol error.
    const iv = readExactBase64(spec, r, 'iv', CIPHER_IV_BYTES[mode], `the IV of ${params.alg}`);
    // CBC has no tag; a stray one is not returned, since decrypt refuses a tag with CBC.
    if (!isAuthenticated(mode)) return { ciphertext, iv };
    return { ciphertext, iv, tag: readExactBase64(spec, r, 'tag', CIPHER_TAG_BYTES, `the tag of ${params.alg}`) };
  }

  // implements: REQ-OPS-009, REQ-OPS-015
  async decrypt(params: DecryptParams, options?: CallOptions): Promise<Uint8Array> {
    const kid = validateKid(params?.kid);
    // implements: REQ-API-005 — a ciphertext is 1..2064 bytes (OAS 12098-12105).
    const msg = validateMessage(params.msg, 'msg', { max: MAX_CIPHERTEXT_BYTES });
    const mode = cipherMode(params.alg);
    if (mode === 'CBC' && msg.length % AES_BLOCK_BYTES !== 0) {
      throw new HemValidationError(`Invalid msg: a CBC ciphertext is a multiple of ${AES_BLOCK_BYTES} bytes`, { parameter: 'msg' });
    }
    const body: Record<string, unknown> = { kid, msg: bytesToBase64(msg), alg: params.alg };
    const ivLengths = DECRYPT_IV_BYTES[mode];
    // Required for every mode, checked before the key lookup by the device (OAS 12108-12115).
    if (!(params.iv instanceof Uint8Array) || !ivLengths.includes(params.iv.length)) {
      throw new HemValidationError(`Invalid iv: ${params.alg} needs the ${ivLengths.join(' or ')}-byte IV returned by encryption`, { parameter: 'iv' });
    }
    body['iv'] = bytesToBase64(params.iv);
    if (isAuthenticated(mode)) {
      if (!(params.tag instanceof Uint8Array) || params.tag.length !== CIPHER_TAG_BYTES) {
        throw new HemValidationError(`Invalid tag: ${params.alg} needs the ${CIPHER_TAG_BYTES}-byte tag returned by encryption`, { parameter: 'tag' });
      }
      body['tag'] = bytesToBase64(params.tag);
    } else if (params.tag !== undefined) {
      // A library rule: the device validates and ignores a CBC tag (OAS 12116-12123).
      throw new HemValidationError('Invalid tag: CBC has no authentication tag', { parameter: 'tag' });
    }
    addAad(body, params.aad, mode);
    addAgreedKey(body, params, true);
    const r = await invoke(this.#context, CRYPTO_DECRYPT, { params: { kid }, body }, options);
    return readBase64(CRYPTO_DECRYPT, r, 'plaintext');
  }

  // implements: REQ-OPS-010
  async ecdh(params: EcdhParams, options?: CallOptions): Promise<Uint8Array> {
    const kid = validateKid(params?.kid);
    // A raw peer key over 70 bytes is 400 before the operation (OAS 11650-11660).
    const body: Record<string, unknown> = { kid, ...peerFields(params.peer, 'peer', { maxPubkeyBytes: MAX_PEER_PUBKEY_BYTES }) };
    if (params.alg !== undefined) body['alg'] = validateEcdhDigest(params.alg);
    let r: ResponseObject;
    try {
      r = await invoke(this.#context, CRYPTO_ECDH, { params: { kid }, body }, options);
    } catch (error) {
      // The 403 of a raw request is most likely the raw-secret rule, checked after the agreement (OAS 6590-6599, 6699-6703);
      // a 403 of the login this call ran (the challenge, a clock not set) is not, and keeps its own message.
      if (params.alg === undefined && error instanceof HemForbiddenError && error.status === 403 && error.operation === CRYPTO_ECDH.name) throw copyError(error, {}, `${error.message}: ${RAW_ECDH_403}`);
      throw error;
    }
    return readBase64(CRYPTO_ECDH, r, 'ecdh');
  }

  // implements: REQ-OPS-016
  async ecdhHkdf(params: EcdhHkdfParams, options?: CallOptions): Promise<Uint8Array[]> {
    const kid = validateKid(params?.kid);
    const peer = peerFields(params.peer, 'peer', { maxPubkeyBytes: MAX_PEER_PUBKEY_BYTES });
    if (!(ECDH_HKDF_ALGORITHMS as readonly string[]).includes(params.alg as string)) {
      throw new HemValidationError(`Invalid alg: must be one of ${ECDH_HKDF_ALGORITHMS.join(', ')}`, { parameter: 'alg' });
    }
    const { items, lengths } = hkdfArgs(params.alg, params.derivations);
    // Always hkdf_args, never the single hkdf_* fields: one wire form, one reply shape (OAS 12336-12346).
    const body: Record<string, unknown> = { kid, ...peer, alg: params.alg, hkdf_args: items };
    const r = await invoke(this.#context, CRYPTO_ECDH_HKDF, { params: { kid }, body }, options);
    return readHkdfOutputs(r, lengths);
  }

  // implements: REQ-OPS-017, REQ-AUTH-030, REQ-SYS-017, REQ-API-009
  async random(length?: number, options?: CallOptions): Promise<Uint8Array> {
    if (length === undefined) {
      const r = await invoke(this.#context, CRYPTO_RANDOM, {}, options);
      return readSecretBytes(CRYPTO_RANDOM, r, 'rnd', DEFAULT_RANDOM_BYTES);
    }
    // One request per call; the path takes 1..8192 in decimal, written without leading zeros (OAS 9038-9048).
    const n = requireInteger(length, 'length', 1, MAX_RANDOM_BYTES);
    const r = await invoke(this.#context, CRYPTO_RANDOM_N, { params: { n: String(n) } }, options);
    return readSecretBytes(CRYPTO_RANDOM_N, r, 'rnd', n);
  }

  // implements: REQ-OPS-018, REQ-API-009
  async kdf(params: KdfParams, options?: CallOptions): Promise<Uint8Array> {
    const { kid, length, body } = kdfBody(params);
    let r: ResponseObject;
    try {
      r = await invoke(this.#context, CRYPTO_KDF, { params: { kid }, body }, options);
    } catch (error) {
      // implements: REQ-OPS-018, REQ-API-002 — after the checks before sending, the device's 400 is the key type (OAS 6822-6829);
      // a 400 of the login this call ran keeps its own message. The added text is fixed (REQ-API-009).
      if (error instanceof HemBadRequestError && error.status === 400 && error.operation === CRYPTO_KDF.name) throw copyError(error, {}, `${error.message}: ${KDF_400}`);
      throw error;
    }
    return readSecretBytes(CRYPTO_KDF, r, 'okm', length);
  }

  // implements: REQ-OPS-019, REQ-API-009
  async otpGenerate(params: OtpParams, options?: CallOptions): Promise<OtpCode> {
    for (const parameter of ['code', 'window'] as const) {
      // Present, the device would verify instead of computing (OAS 11854-11866).
      if ((params as unknown as Record<string, unknown> | undefined)?.[parameter] !== undefined) {
        throw new HemValidationError(`Invalid ${parameter}: checking a code is crypto.otpVerify`, { parameter });
      }
    }
    const { kid, body, expected } = otpBody(params);
    const spec = CRYPTO_OTP_GENERATE;
    const r = await invokeOtp(params, spec, () => invoke(this.#context, spec, { params: { kid }, body }, options));
    const code = r['code'];
    // The code is a credential: the error names its expected form, never its value.
    if (typeof code !== 'string' || !new RegExp(`^[0-9]{${expected.digits}}$`).test(code)) {
      throw new HemProtocolError(`${spec.name}: response field "code" is not ${expected.digits} decimal digits`, { operation: spec.name });
    }
    return { code, step: checkOtpStep(spec, readInteger(spec, r, 'step'), expected) };
  }

  // implements: REQ-OPS-020, REQ-OPS-004, REQ-API-009
  async otpVerify(params: OtpVerifyParams, options?: CallOptions): Promise<OtpVerification> {
    const { kid, body, expected } = otpBody(params);
    const code = params.code as unknown;
    if (typeof code !== 'string' || !new RegExp(`^[0-9]{${expected.digits}}$`).test(code)) {
      throw new HemValidationError(`Invalid code: must be exactly ${expected.digits} decimal digits`, { parameter: 'code' });
    }
    body['code'] = code;
    if (params.window !== undefined) body['window'] = requireInteger(params.window, 'window', 0, MAX_OTP_WINDOW);
    const window = (body['window'] as number | undefined) ?? DEFAULT_OTP_WINDOW;
    const spec = CRYPTO_OTP_VERIFY;
    const { verified, response } = await invokeOtp(params, spec, () => invokeVerify(this.#context, spec, { params: { kid }, body }, options));
    // A step beside false is ignored: false is the answer, and the result carries a step only on a match.
    if (!verified) return { verified };
    if (response['step'] === undefined || response['step'] === null) throw new HemProtocolError(`${spec.name}: a match without the matching step`, { operation: spec.name });
    return { verified, step: checkOtpStep(spec, readInteger(spec, response, 'step'), expected, window) };
  }

  // implements: REQ-OPS-011, REQ-API-009
  async mlkemEncaps(params: MlkemEncapsParams, options?: CallOptions): Promise<MlkemEncapsulation> {
    const kid = validateKid(params?.kid);
    const spec = CRYPTO_MLKEM_ENCAPS;
    const r = await invoke(this.#context, spec, { params: { kid }, body: { kid } }, options);
    const alg = readAlg(spec, r, Object.keys(MLKEM_CIPHERTEXT_BYTES) as (keyof typeof MLKEM_CIPHERTEXT_BYTES)[]);
    return { alg, sharedSecret: readExactBytes(spec, r, 'ss', MLKEM_SHARED_SECRET_BYTES), ciphertext: readExactBytes(spec, r, 'ct', MLKEM_CIPHERTEXT_BYTES[alg]) };
  }

  // implements: REQ-OPS-012, REQ-API-009
  async mlkemDecaps(params: MlkemDecapsParams, options?: CallOptions): Promise<MlkemDecapsulation> {
    const kid = validateKid(params?.kid);
    if (!(params.ct instanceof Uint8Array)) throw new HemValidationError('Invalid ct: must be a Uint8Array', { parameter: 'ct' });
    if (!MLKEM_CIPHERTEXT_SIZES.includes(params.ct.length)) {
      throw new HemValidationError(`Invalid ct: an ML-KEM ciphertext is ${MLKEM_CIPHERTEXT_SIZES.join(', ')} bytes`, { parameter: 'ct' });
    }
    const spec = CRYPTO_MLKEM_DECAPS;
    const r = await invoke(this.#context, spec, { params: { kid }, body: { kid, ct: bytesToBase64(params.ct) } }, options);
    // The name must be the set of the ciphertext sent (the key's, or the device answers 400): a 1.2.2-style unrelated string fails closed.
    const alg = readAlg(spec, r, [mlkemSetOf(params.ct.length)]);
    return { alg, sharedSecret: readExactBytes(spec, r, 'ss', MLKEM_SHARED_SECRET_BYTES) };
  }

  // implements: REQ-OPS-021, REQ-AUTH-005, REQ-API-009
  async xwingEncaps(params: XwingEncapsParams, options?: CallOptions): Promise<MlkemEncapsulation> {
    const { kid, extKid } = xwingKids(params);
    const spec = CRYPTO_XWING_ENCAPS;
    const r = await invoke(this.#context, spec, { params: { kid, ext_kid: extKid }, body: { kid, ext_kid: extKid } }, options);
    const alg = readAlg(spec, r, [XWING_ALG]);
    return { alg, sharedSecret: readExactBytes(spec, r, 'ss', MLKEM_SHARED_SECRET_BYTES), ciphertext: readExactBytes(spec, r, 'ct', XWING_CIPHERTEXT_BYTES) };
  }

  // implements: REQ-OPS-022, REQ-AUTH-005, REQ-API-009
  async xwingDecaps(params: XwingDecapsParams, options?: CallOptions): Promise<MlkemDecapsulation> {
    const { kid, extKid } = xwingKids(params);
    const ct = params.ct;
    if (!(ct instanceof Uint8Array)) throw new HemValidationError('Invalid ct: must be a Uint8Array', { parameter: 'ct' });
    // The device checks the length before either key lookup (OAS 7278-7281).
    if (ct.length !== XWING_CIPHERTEXT_BYTES) throw new HemValidationError(`Invalid ct: an X-Wing ciphertext is exactly ${XWING_CIPHERTEXT_BYTES} bytes`, { parameter: 'ct' });
    const spec = CRYPTO_XWING_DECAPS;
    const r = await invoke(this.#context, spec, { params: { kid, ext_kid: extKid }, body: { kid, ext_kid: extKid, ct: bytesToBase64(ct) } }, options);
    const alg = readAlg(spec, r, [XWING_ALG]);
    return { alg, sharedSecret: readExactBytes(spec, r, 'ss', MLKEM_SHARED_SECRET_BYTES) };
  }

  // implements: REQ-OPS-023, REQ-AUTH-005, REQ-AUTH-030
  async hpkeSeal(params: HpkeSealParams, options?: CallOptions): Promise<HpkeSealed> {
    const request = hpkeSealRequest(params);
    const { spec } = request;
    let r: ResponseObject;
    try {
      r = await invoke(this.#context, spec, { params: request.params, body: request.body }, options);
    } catch (error) {
      // The device's 403 has no body (OAS 327); a 403 of the login this call ran keeps its own message.
      if (error instanceof HemForbiddenError && error.status === 403 && error.operation === spec.name) {
        throw copyError(error, {}, `${error.message}: ${spec === CRYPTO_HPKE_SEAL_PUBKEY ? HPKE_SEAL_PUBKEY_403 : HPKE_SEAL_KEY_403}`);
      }
      throw error;
    }
    const suite = readHpkeSuite(spec, r, request.expected);
    return {
      suite,
      enc: readHpkeBytes(spec, r, 'enc', HPKE_KEM_PARAMETERS[suite.kem].encBytes, `the enc of ${suite.kem}`),
      ciphertext: readHpkeBytes(spec, r, 'ct', request.msgBytes + HPKE_TAG_BYTES, 'the message length + 16'),
    };
  }

  // implements: REQ-OPS-024, REQ-AUTH-005, REQ-API-009
  async hpkeOpen(params: HpkeOpenParams, options?: CallOptions): Promise<HpkeOpened> {
    const request = hpkeOpenRequest(params);
    const { spec } = request;
    let r: ResponseObject;
    try {
      r = await invoke(this.#context, spec, { params: request.params, body: request.body }, options);
    } catch (error) {
      if ((error instanceof HemForbiddenError || error instanceof HemOperationFailedError) && error.operation === spec.name && (error.status === 403 || error.status === 406)) {
        throw copyError(error, {}, `${error.message}: ${error.status === 403 ? HPKE_OPEN_403 : HPKE_OPEN_406}`);
      }
      throw error;
    }
    const suite = readHpkeSuite(spec, r, request.expected);
    return { suite, plaintext: readHpkeBytes(spec, r, 'plaintext', request.ctBytes - HPKE_TAG_BYTES, 'the ct length − 16') };
  }

  // implements: REQ-OPS-013
  async mldsaSign(params: MldsaSignParams, options?: CallOptions): Promise<MldsaSignature> {
    const { kid, body } = mldsaBody(params);
    const spec = CRYPTO_MLDSA_SIGN;
    const r = await invoke(this.#context, spec, { params: { kid }, body }, options);
    const alg = readAlg(spec, r, Object.keys(MLDSA_SIGNATURE_BYTES) as (keyof typeof MLDSA_SIGNATURE_BYTES)[]);
    return { alg, signature: readExactBytes(spec, r, 'sign', MLDSA_SIGNATURE_BYTES[alg]) };
  }

  // implements: REQ-OPS-014
  async mldsaVerify(params: MldsaVerifyParams, options?: CallOptions): Promise<boolean> {
    const { kid, body } = mldsaBody(params);
    const sign = requireNonEmptyBytes(params.sign, 'sign', MLDSA_SIGNATURE_BYTES.MLDSA87);
    body['sign'] = bytesToBase64(sign);
    // The body limit is checked here so that the refusal can name the modes for long messages (OAS 7732-7734).
    const size = JSON.stringify(body).length;
    if (size > MAX_JSON_BODY_BYTES) {
      throw new HemValidationError(
        `Invalid body: request body is ${size} bytes; the device accepts at most ${MAX_JSON_BODY_BYTES} — for a long message verify its digest in a HashML-DSA-* mode or its mu in ML-DSA-mu`,
        { parameter: 'body' },
      );
    }
    return (await invokeVerify(this.#context, CRYPTO_MLDSA_VERIFY, { params: { kid }, body }, options)).verified;
  }

  // implements: REQ-OPS-002, REQ-OPS-015
  async wrap(params: WrapParams, options?: CallOptions): Promise<Uint8Array> {
    const kid = validateKid(params?.kid);
    const msg = validateMessage(params.msg);
    requireMultipleOf8(msg);
    // The device answers 400 after the key lookup for the alignment and 406 for 8 bytes (OAS 12163-12170).
    if (msg.length < MIN_WRAP_INPUT_BYTES) throw new HemValidationError(`Invalid msg: must be at least ${MIN_WRAP_INPUT_BYTES} bytes`, { parameter: 'msg' });
    const r = await invoke(this.#context, CRYPTO_WRAP, { params: { kid }, body: wrapBody(kid, msg, params) }, options);
    return readBase64(CRYPTO_WRAP, r, 'wrapped');
  }

  // implements: REQ-OPS-003, REQ-OPS-015
  async unwrap(params: WrapParams, options?: CallOptions): Promise<Uint8Array> {
    const kid = validateKid(params?.kid);
    // implements: REQ-API-005 — wrapped data is 1..2064 bytes, a multiple of 8 (OAS 12212-12219).
    const msg = validateMessage(params.msg, 'msg', { max: MAX_CIPHERTEXT_BYTES });
    requireMultipleOf8(msg);
    // The shortest RFC 3394 output, a 16-byte key plus 8; the device answers 406 (OAS 12212-12219).
    if (msg.length < MIN_WRAPPED_BYTES) throw new HemValidationError(`Invalid msg: wrapped data is at least ${MIN_WRAPPED_BYTES} bytes`, { parameter: 'msg' });
    const r = await invoke(this.#context, CRYPTO_UNWRAP, { params: { kid }, body: wrapBody(kid, msg, params) }, options);
    return readBase64(CRYPTO_UNWRAP, r, 'unwrapped');
  }
}
