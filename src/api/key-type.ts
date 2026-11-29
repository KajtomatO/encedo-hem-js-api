/**
 * Key types: the values accepted by key creation, and the parsing of the
 * `type` string the device reports.
 *
 * @packageDocumentation
 */

/**
 * Key types that `keys.create` accepts: the 24 names of `KeymgmtTypeName`
 * (OAS 11417-11420). `SHA2-*` and `SHA3-*` types are HMAC keys; `SHA1` is a
 * 20-byte HOTP / TOTP seed that only the OTP operation uses (OAS 4757-4759).
 */
// implements: REQ-KEY-001
export const KEY_TYPES = Object.freeze([
  'SECP256R1',
  'SECP384R1',
  'SECP521R1',
  'SECP256K1',
  'CURVE25519',
  'CURVE448',
  'ED25519',
  'ED448',
  'SHA2-256',
  'SHA2-384',
  'SHA2-512',
  'SHA3-256',
  'SHA3-384',
  'SHA3-512',
  'SHA1',
  'AES128',
  'AES192',
  'AES256',
  'MLKEM512',
  'MLKEM768',
  'MLKEM1024',
  'MLDSA44',
  'MLDSA65',
  'MLDSA87',
] as const);

/** A key type that can be created. */
export type KeyType = (typeof KEY_TYPES)[number];

/** Asymmetric key types whose public key `keys.import` accepts (OAS 11544-11547). */
export const IMPORTABLE_KEY_TYPES = Object.freeze([
  'SECP256R1',
  'SECP384R1',
  'SECP521R1',
  'SECP256K1',
  'CURVE25519',
  'CURVE448',
  'ED25519',
  'ED448',
  'MLKEM512',
  'MLKEM768',
  'MLKEM1024',
  'MLDSA44',
  'MLDSA65',
  'MLDSA87',
] as const);

/** A key type that can be imported. */
export type ImportableKeyType = (typeof IMPORTABLE_KEY_TYPES)[number];

/**
 * Key types `keys.derive` can produce: the 18 of `KeymgmtDeriveRequest.type`
 * (OAS 11590-11596) — the creatable types without the post-quantum ones,
 * `SHA1` (a 20-byte OTP seed) included. ML-KEM and ML-DSA cannot be derived
 * (400, OAS 5170).
 */
// implements: REQ-KEY-009
export const DERIVABLE_KEY_TYPES = Object.freeze([
  'SECP256R1',
  'SECP384R1',
  'SECP521R1',
  'SECP256K1',
  'CURVE25519',
  'CURVE448',
  'ED25519',
  'ED448',
  'SHA2-256',
  'SHA2-384',
  'SHA2-512',
  'SHA3-256',
  'SHA3-384',
  'SHA3-512',
  'SHA1',
  'AES128',
  'AES192',
  'AES256',
] as const);

/** A key type that can be derived. */
export type DerivableKeyType = (typeof DERIVABLE_KEY_TYPES)[number];

/**
 * Usage modes of `keys.create` and `keys.derive` (OAS 11485-11497,
 * 11612-11621). The literals are exact and case-sensitive (`ExDSA,ECDH` is
 * refused). `ECDH_RAW` / `ECDH_RAW,ExDSA` are `ECDH` / `ECDH,ExDSA` plus the
 * `ECDH_RAW` flag: the key returns its raw ECDH secret without the
 * `raw_ecdh_enabled` policy (OAS 4762-4765). `HPKE` makes an HPKE-only key
 * and is accepted only for the {@link HPKE_KEY_TYPES} (OAS 4759, 4846-4847).
 */
// implements: REQ-KEY-001
export const KEY_MODES = Object.freeze(['ECDH', 'ExDSA', 'ECDH,ExDSA', 'ECDH_RAW', 'ECDH_RAW,ExDSA', 'HPKE'] as const);

/** A key usage mode of create and derive. */
export type KeyMode = (typeof KEY_MODES)[number];

/**
 * Usage modes of `keys.import` (OAS 11560-11567): `HPKE`, `ECDH_RAW` and
 * `ECDH_RAW,ExDSA` are refused there (raw ECDH needs the private key).
 */
// implements: REQ-KEY-008
export const IMPORT_KEY_MODES = Object.freeze(['ECDH', 'ExDSA', 'ECDH,ExDSA'] as const);

/** A key usage mode of import. */
export type ImportKeyMode = (typeof IMPORT_KEY_MODES)[number];

/**
 * Key types that accept the mode `HPKE` in create (OAS 4846-4847) — and,
 * among the derivable types, in derive (OAS 11612-11621): the three NIST
 * curves (not `SECP256K1`), X25519, X448 and ML-KEM.
 */
// implements: REQ-KEY-001
export const HPKE_KEY_TYPES = Object.freeze(['SECP256R1', 'SECP384R1', 'SECP521R1', 'CURVE25519', 'CURVE448', 'MLKEM512', 'MLKEM768', 'MLKEM1024'] as const);

/**
 * The exact decoded length of a public key `keys.import` takes, per type
 * (OAS 5021-5031): compressed SEC1 points for `SECP*`, raw keys otherwise.
 */
// implements: REQ-KEY-008
export const IMPORT_PUBKEY_BYTES: Readonly<Record<ImportableKeyType, number>> = Object.freeze({
  SECP256R1: 33,
  SECP384R1: 49,
  SECP521R1: 67,
  SECP256K1: 33,
  CURVE25519: 32,
  CURVE448: 56,
  ED25519: 32,
  ED448: 57,
  MLKEM512: 800,
  MLKEM768: 1184,
  MLKEM1024: 1568,
  MLDSA44: 1312,
  MLDSA65: 1952,
  MLDSA87: 2592,
});

/**
 * Attribute flags that prefix the algorithm in a reported key type, in the
 * order the device writes them (OAS 11264-11280). `ECDH_RAW` only ever
 * follows `ECDH`; `HPKE` marks an HPKE-only key.
 */
// implements: REQ-KEY-005
export const KEY_FLAGS = Object.freeze(['ATT', 'PKEY', 'ECDH', 'ECDH_RAW', 'ExDSA', 'CERT', 'PQC', 'HPKE'] as const);

/** An attribute flag of a stored key. */
export type KeyFlag = (typeof KEY_FLAGS)[number];

/**
 * Algorithm names a reported key type can end in: the creatable types plus
 * `GENERIC_DER` (system records, OAS 11240-11241); `DER_PKEY` is the firmware
 * 1.2.2 get literal, kept for tolerance.
 */
export const KEY_ALGORITHMS: readonly string[] = Object.freeze([...KEY_TYPES, 'GENERIC_DER', 'DER_PKEY']);

/** A reported key type, split into flags and algorithm. */
export interface KeyTypeInfo {
  /** The string exactly as the device sent it. */
  readonly raw: string;
  /** Recognised attribute flags, in the order sent. */
  readonly flags: readonly KeyFlag[];
  /** The algorithm: the last token that is not a flag; `undefined` if there is none. */
  readonly algorithm: string | undefined;
  /** Tokens that are neither a known flag nor a known algorithm name. */
  readonly unknown: readonly string[];
}

const flagSet: ReadonlySet<string> = new Set(KEY_FLAGS);
const algorithmSet: ReadonlySet<string> = new Set(KEY_ALGORITHMS);

/**
 * Parse a key type. List, search, get and the create / derive replies report
 * comma-joined flags followed by the type name, such as
 * `ATT,PKEY,ECDH,ExDSA,SECP256R1` (OAS 11264-11280); a key without flags (a
 * derived symmetric key, an imported `SECP*` key without mode) has the bare
 * name, and an unknown subtype leaves the name empty (`PKEY,`), which parses
 * to no algorithm. Unknown tokens never raise an error: they are kept in
 * `unknown`, and `raw` keeps the original string.
 */
// implements: REQ-KEY-005
export function parseKeyType(raw: string): KeyTypeInfo {
  const tokens = raw.split(',').map((token) => token.trim()).filter((token) => token !== '');
  const flags = tokens.filter((token): token is KeyFlag => flagSet.has(token));
  const others = tokens.filter((token) => !flagSet.has(token));
  return {
    raw,
    flags,
    algorithm: others.at(-1),
    unknown: others.filter((token) => !algorithmSet.has(token)),
  };
}
