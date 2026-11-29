/**
 * HPKE (RFC 9180) of firmware 1.3.1: the suite tables, the operation
 * descriptions and the request and reply rules of `crypto.hpkeSeal` and
 * `crypto.hpkeOpen` (M4). Base mode, single shot, one recipient
 * (OAS 7333-7589, 12541-12701).
 *
 * @packageDocumentation
 */
import { base64ToBytes, bytesToBase64 } from '../codec/base64.js';
import { MAX_CIPHERTEXT_BYTES, MAX_MESSAGE_BYTES, validateKid, validateMessage, validateOptionalBytes } from '../codec/validate.js';
import { HemProtocolError, HemValidationError } from '../errors.js';
import { ANY_TOKEN, type OperationSpec, type ResponseObject } from './core.js';

/**
 * HPKE KEM names (`CryptoHpkeKemName`, OAS 12541-12547), case-sensitive.
 * The KEM of a stored recipient comes from its key type: `SECP256R1`,
 * `SECP384R1`, `SECP521R1`, `CURVE25519`, `CURVE448`, `MLKEM512`,
 * `MLKEM768`, `MLKEM1024`, and `X-Wing` for an `MLKEM768` key with a
 * `CURVE25519` key (OAS 7347-7360).
 */
export const HPKE_KEMS = Object.freeze(['DHKEM-P256', 'DHKEM-P384', 'DHKEM-P521', 'DHKEM-X25519', 'DHKEM-X448', 'MLKEM512', 'MLKEM768', 'MLKEM1024', 'X-Wing'] as const);

/** An HPKE KEM name. */
export type HpkeKem = (typeof HPKE_KEMS)[number];

/** HPKE KDF names (`CryptoHpkeKdfName`, OAS 12549-12552), case-sensitive. */
export const HPKE_KDFS = Object.freeze(['HKDF-SHA256', 'HKDF-SHA384', 'HKDF-SHA512'] as const);

/** An HPKE KDF name. */
export type HpkeKdf = (typeof HPKE_KDFS)[number];

/** HPKE AEAD names (`CryptoHpkeAeadName`, OAS 12554-12557), case-sensitive; the export-only AEAD is not an API value. */
export const HPKE_AEADS = Object.freeze(['AES128-GCM', 'AES256-GCM', 'CHACHA20-POLY1305'] as const);

/** An HPKE AEAD name. */
export type HpkeAead = (typeof HPKE_AEADS)[number];

/** The sizes, IANA id and default KDF and AEAD of one HPKE KEM. */
export interface HpkeKemParameters {
  /** The IANA KEM id, as in the reply's `suite`. */
  readonly id: number;
  /** `Nenc`: the size of the encapsulated key `enc`, in bytes. */
  readonly encBytes: number;
  /** `Npk`: the size of the serialized public key a `pubkey` recipient gives, in bytes. */
  readonly publicKeyBytes: number;
  /** The compressed size of a NIST-curve public key, also accepted as a `pubkey` recipient; absent for the other KEMs. */
  readonly compressedPublicKeyBytes?: number;
  /** The KDF the device uses when none is given. */
  readonly defaultKdf: HpkeKdf;
  /** The AEAD the device uses when none is given. */
  readonly defaultAead: HpkeAead;
}

/**
 * The HPKE suite table of the reference (OAS 7347-7360, 12589-12598,
 * 12643-12646): per KEM its IANA id, `Nenc`, `Npk` (and the compressed
 * NIST size) and the default KDF and AEAD, which follow the MLS cipher
 * suites (RFC 9420) where MLS has one.
 */
export const HPKE_KEM_PARAMETERS: Readonly<Record<HpkeKem, HpkeKemParameters>> = Object.freeze({
  'DHKEM-P256': Object.freeze({ id: 0x0010, encBytes: 65, publicKeyBytes: 65, compressedPublicKeyBytes: 33, defaultKdf: 'HKDF-SHA256', defaultAead: 'AES128-GCM' }),
  'DHKEM-P384': Object.freeze({ id: 0x0011, encBytes: 97, publicKeyBytes: 97, compressedPublicKeyBytes: 49, defaultKdf: 'HKDF-SHA384', defaultAead: 'AES256-GCM' }),
  'DHKEM-P521': Object.freeze({ id: 0x0012, encBytes: 133, publicKeyBytes: 133, compressedPublicKeyBytes: 67, defaultKdf: 'HKDF-SHA512', defaultAead: 'AES256-GCM' }),
  'DHKEM-X25519': Object.freeze({ id: 0x0020, encBytes: 32, publicKeyBytes: 32, defaultKdf: 'HKDF-SHA256', defaultAead: 'AES128-GCM' }),
  'DHKEM-X448': Object.freeze({ id: 0x0021, encBytes: 56, publicKeyBytes: 56, defaultKdf: 'HKDF-SHA512', defaultAead: 'AES256-GCM' }),
  MLKEM512: Object.freeze({ id: 0x0040, encBytes: 768, publicKeyBytes: 800, defaultKdf: 'HKDF-SHA256', defaultAead: 'AES128-GCM' }),
  MLKEM768: Object.freeze({ id: 0x0041, encBytes: 1088, publicKeyBytes: 1184, defaultKdf: 'HKDF-SHA256', defaultAead: 'AES256-GCM' }),
  MLKEM1024: Object.freeze({ id: 0x0042, encBytes: 1568, publicKeyBytes: 1568, defaultKdf: 'HKDF-SHA512', defaultAead: 'AES256-GCM' }),
  'X-Wing': Object.freeze({ id: 0x647a, encBytes: 1120, publicKeyBytes: 1216, defaultKdf: 'HKDF-SHA256', defaultAead: 'AES256-GCM' }),
} as const);

/** IANA ids of the HPKE KDFs (OAS 12549-12552). */
export const HPKE_KDF_IDS: Readonly<Record<HpkeKdf, number>> = Object.freeze({ 'HKDF-SHA256': 0x0001, 'HKDF-SHA384': 0x0002, 'HKDF-SHA512': 0x0003 });
/** IANA ids of the HPKE AEADs (OAS 12554-12557). */
export const HPKE_AEAD_IDS: Readonly<Record<HpkeAead, number>> = Object.freeze({ 'AES128-GCM': 0x0001, 'AES256-GCM': 0x0002, 'CHACHA20-POLY1305': 0x0003 });

/** Largest message {@link CryptoApi.hpkeSeal} takes, in bytes (OAS 12619-12622). */
export const MAX_HPKE_MESSAGE_BYTES = MAX_MESSAGE_BYTES;
/** Largest HPKE `info`, in bytes (OAS 12608-12612). */
export const MAX_HPKE_INFO_BYTES = 128;
/** Largest HPKE `aad`, in bytes (OAS 12613-12617). */
export const MAX_HPKE_AAD_BYTES = 256;
/** The AEAD tag at the end of an HPKE ciphertext, in bytes (OAS 7370-7372). */
export const HPKE_TAG_BYTES = 16;
/** Largest HPKE ciphertext, message and tag, in bytes (OAS 12686-12690). */
export const MAX_HPKE_CIPHERTEXT_BYTES = MAX_CIPHERTEXT_BYTES;
/** Largest encapsulated key `enc` {@link CryptoApi.hpkeOpen} takes, in bytes: the ML-KEM-1024 `Nenc` (OAS 12681-12685). */
export const MAX_HPKE_ENC_BYTES = 1568;

/** The suite fields of an HPKE reply (`CryptoHpkeSuiteFields`, OAS 12624-12638). */
export interface HpkeSuite {
  /** The HPKE mode: always `base`. */
  readonly mode: 'base';
  /** The IANA ids `kkkk-dddd-aaaa`, four lower-case hex digits each (for example `0020-0001-0001`). */
  readonly suite: string;
  readonly kem: HpkeKem;
  readonly kdf: HpkeKdf;
  readonly aead: HpkeAead;
}

/** The suite and context inputs that seal and open share; open must repeat the values of the seal. */
export interface HpkeContextParams {
  /** One of {@link HPKE_KDFS}; omitted, the device uses the KEM's default ({@link HPKE_KEM_PARAMETERS}). */
  kdf?: HpkeKdf | undefined;
  /** One of {@link HPKE_AEADS}; omitted, the device uses the KEM's default ({@link HPKE_KEM_PARAMETERS}). */
  aead?: HpkeAead | undefined;
  /**
   * The HPKE key-schedule `info`, 1 to 128 bytes, used as it is (no Encedo
   * label: the HPKE suite id separates the domains). Omit for none; an
   * empty value is refused.
   */
  info?: Uint8Array | undefined;
  /** The AEAD associated data, 1 to 256 bytes. Omit for none; an empty value is refused. */
  aad?: Uint8Array | undefined;
}

/** {@link CryptoApi.hpkeSeal} to a key stored in the HEM. */
export interface HpkeSealToKeyParams extends HpkeContextParams {
  /**
   * The recipient key: `SECP256R1`, `SECP384R1`, `SECP521R1`, `CURVE25519`,
   * `CURVE448`, `MLKEM512`, `MLKEM768` or `MLKEM1024` (with `extKid`, an
   * `MLKEM768` key). A public key stored by `keys.import` needs no flag; a
   * key pair must have been created or derived with mode `HPKE`.
   */
  kid: string;
  /** X-Wing only: the `CURVE25519` key that pairs with the `MLKEM768` `kid`, sent as `ext_kid`; it must differ from `kid`. */
  extKid?: string | undefined;
  /** Not with `kid`: refused when given. */
  pubkey?: undefined;
  /** Not with `kid` (the KEM comes from the key type): refused when given. */
  kem?: undefined;
  /** The message, 1 to 2048 bytes. */
  msg: Uint8Array;
}

/** {@link CryptoApi.hpkeSeal} to a recipient outside the HEM. */
export interface HpkeSealToPublicKeyParams extends HpkeContextParams {
  /**
   * The recipient's HPKE serialized public key (`SerializePublicKey`):
   * exactly `publicKeyBytes` of `kem` in {@link HPKE_KEM_PARAMETERS} — NIST
   * curves `04 || X || Y` or compressed, X25519 / X448 little-endian, the
   * ML-KEM encoded key, X-Wing `pk_M || pk_X`.
   */
  pubkey: Uint8Array;
  /** The KEM of `pubkey`, one of {@link HPKE_KEMS}. */
  kem: HpkeKem;
  /** Not with `pubkey`: refused when given. */
  kid?: undefined;
  /** Not with `pubkey`: refused when given. */
  extKid?: undefined;
  /** The message, 1 to 2048 bytes. */
  msg: Uint8Array;
}

/** Parameters of {@link CryptoApi.hpkeSeal}: exactly one recipient, a stored key or a public key with its KEM. */
export type HpkeSealParams = HpkeSealToKeyParams | HpkeSealToPublicKeyParams;

/** Result of {@link CryptoApi.hpkeSeal}: send `enc`, `ciphertext`, the suite, `info` and `aad` to the recipient. */
export interface HpkeSealed {
  readonly suite: HpkeSuite;
  /** The encapsulated key, `encBytes` of the reported KEM. */
  readonly enc: Uint8Array;
  /** The AEAD ciphertext followed by its 16-byte tag: the message length + 16. */
  readonly ciphertext: Uint8Array;
}

/** Parameters of {@link CryptoApi.hpkeOpen}. */
export interface HpkeOpenParams extends HpkeContextParams {
  /** The recipient private key, created or derived with mode `HPKE` (with `extKid`, an `MLKEM768` key). */
  kid: string;
  /** X-Wing only: the `CURVE25519` private key of mode `HPKE`, sent as `ext_kid`; it must differ from `kid`. */
  extKid?: string | undefined;
  /** The encapsulated key from the seal, 1 to 1568 bytes; the device requires exactly `encBytes` of the key's KEM. */
  enc: Uint8Array;
  /** The ciphertext and its tag, 17 to 2064 bytes. */
  ct: Uint8Array;
  /** A seal parameter: refused here, so that seal parameters are not passed by mistake. */
  pubkey?: undefined;
  /** A seal parameter (the KEM comes from the key type): refused here. */
  kem?: undefined;
}

/** Result of {@link CryptoApi.hpkeOpen}. */
export interface HpkeOpened {
  readonly suite: HpkeSuite;
  /** The opened message: secret material, do not log it. */
  readonly plaintext: Uint8Array;
}

const SUITE_FIELDS = ['mode', 'suite', 'kem', 'kdf', 'aead'] as const;

/** `POST /api/crypto/hpke/seal` to one stored key: `keymgmt:use:<kid>`, role `M` refused (OAS 7376-7380). */
// implements: REQ-OPS-023, REQ-AUTH-005
export const CRYPTO_HPKE_SEAL: OperationSpec = {
  name: 'crypto.hpkeSeal',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/hpke/seal',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: [...SUITE_FIELDS, 'enc', 'ct'],
  variant: 'kid',
  // The request carries the plaintext (REQ-API-009): errors never carry a body or a cause.
  sensitive: true,
};

/** `POST /api/crypto/hpke/seal` to an X-Wing pair: one token holding both key scopes, `kid` first (OAS 7376-7377). */
// implements: REQ-OPS-023, REQ-AUTH-005
export const CRYPTO_HPKE_SEAL_XWING: OperationSpec = { ...CRYPTO_HPKE_SEAL, scope: ['keymgmt:use:{kid}', 'keymgmt:use:{ext_kid}'], variant: 'kid, ext_kid' };

/** `POST /api/crypto/hpke/seal` to a `pubkey`: no scope check, any valid token, role `M` refused (OAS 252-257, 7381-7386). */
// implements: REQ-OPS-023, REQ-AUTH-030
export const CRYPTO_HPKE_SEAL_PUBKEY: OperationSpec = { ...CRYPTO_HPKE_SEAL, scope: ANY_TOKEN, variant: 'pubkey' };

/** `POST /api/crypto/hpke/open` with one stored key: `keymgmt:use:<kid>`, role `M` refused (OAS 7507-7508). */
// implements: REQ-OPS-024, REQ-AUTH-005
export const CRYPTO_HPKE_OPEN: OperationSpec = {
  name: 'crypto.hpkeOpen',
  group: 'crypto',
  method: 'POST',
  path: '/api/crypto/hpke/open',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: [...SUITE_FIELDS, 'plaintext'],
  variant: 'kid',
  // The reply is the plaintext (REQ-API-009): errors never carry the body.
  sensitive: true,
};

/** `POST /api/crypto/hpke/open` with an X-Wing pair: one token holding both key scopes (OAS 7507-7513). */
// implements: REQ-OPS-024, REQ-AUTH-005
export const CRYPTO_HPKE_OPEN_XWING: OperationSpec = { ...CRYPTO_HPKE_OPEN, scope: ['keymgmt:use:{kid}', 'keymgmt:use:{ext_kid}'], variant: 'kid, ext_kid' };

/** Operations of this module. */
export const HPKE_OPERATIONS: readonly OperationSpec[] = [CRYPTO_HPKE_SEAL, CRYPTO_HPKE_SEAL_XWING, CRYPTO_HPKE_SEAL_PUBKEY, CRYPTO_HPKE_OPEN, CRYPTO_HPKE_OPEN_XWING];

/** The reading added to the 403 of a seal to a stored key (REQ-OPS-023). */
export const HPKE_SEAL_KEY_403 =
  'the token lacks the scope keymgmt:use of the recipient key (or is of role M), or the recipient is a key pair without the HPKE mode flag (create or derive it with mode HPKE)';
/** The reading added to the 403 of a seal to a public key (REQ-OPS-023, OAS 7381-7386). */
export const HPKE_SEAL_PUBKEY_403 = 'a seal to a pubkey recipient refuses a token of role M';
/** The reading added to the 403 of an open (REQ-OPS-024). */
export const HPKE_OPEN_403 = 'the token lacks the scope keymgmt:use of the key (or is of role M), or the key is a private key without the HPKE mode flag (create or derive it with mode HPKE)';
/** The reading added to the 406 of an open (REQ-OPS-024, OAS 7569-7577). */
export const HPKE_OPEN_406 =
  'authentication failed: ct, info, aad, kdf, aead or the key differ from the sealing side, or enc is not a valid point (an ML-KEM or X-Wing enc that was changed fails here too)';

const isOneOf = <T extends string>(names: readonly T[], value: unknown): value is T => typeof value === 'string' && (names as readonly string[]).includes(value);

/** The `kdf` and `aead` of a request, checked against the lists (the device answers 400 for an unknown name, OAS 12599-12606). */
function suiteChoice(params: HpkeContextParams, body: Record<string, unknown>): void {
  if (params.kdf !== undefined) {
    if (!isOneOf(HPKE_KDFS, params.kdf)) throw new HemValidationError(`Invalid kdf: must be one of ${HPKE_KDFS.join(', ')}`, { parameter: 'kdf' });
    body['kdf'] = params.kdf;
  }
  if (params.aead !== undefined) {
    if (!isOneOf(HPKE_AEADS, params.aead)) throw new HemValidationError(`Invalid aead: must be one of ${HPKE_AEADS.join(', ')}`, { parameter: 'aead' });
    body['aead'] = params.aead;
  }
}

/** `info` 1..128 and `aad` 1..256 bytes, present only when given (OAS 12608-12617, 12672-12680). */
// implements: REQ-API-019
function contextFields(params: HpkeContextParams, body: Record<string, unknown>): void {
  const info = validateOptionalBytes(params.info, 'info', MAX_HPKE_INFO_BYTES);
  if (info !== undefined) body['info'] = bytesToBase64(info);
  const aad = validateOptionalBytes(params.aad, 'aad', MAX_HPKE_AAD_BYTES);
  if (aad !== undefined) body['aad'] = bytesToBase64(aad);
}

/** `kid` and an optional `extKid`, both 32 hex and not the same key (a token may not repeat a scope value, OAS 264-268). */
function recipientKids(params: { kid?: unknown; extKid?: unknown }): { kid: string; extKid: string | undefined } {
  const kid = validateKid(params.kid);
  if (params.extKid === undefined) return { kid, extKid: undefined };
  const extKid = validateKid(params.extKid, 'extKid');
  if (extKid === kid) throw new HemValidationError('Invalid extKid: must be another key than kid (an X-Wing pair is an MLKEM768 key and a CURVE25519 key)', { parameter: 'extKid' });
  return { kid, extKid };
}

/** What a reply's suite is checked against: the KEM the request implies, and the KDF and AEAD it named. */
export interface HpkeExpectation {
  /** `X-Wing` with `extKid`; the `kem` of a `pubkey` recipient; `undefined` for one stored key, which may be anything but `X-Wing`. */
  readonly kem: HpkeKem | undefined;
  readonly single: boolean;
  readonly kdf: HpkeKdf | undefined;
  readonly aead: HpkeAead | undefined;
}

/** A checked seal request: the specification of its recipient form, the path parameters, the body and the expectation. */
export interface HpkeSealRequest {
  readonly spec: OperationSpec;
  readonly params: Readonly<Record<string, string>>;
  readonly body: Record<string, unknown>;
  readonly expected: HpkeExpectation;
  readonly msgBytes: number;
}

/**
 * The seal request, checked before anything is sent: exactly one
 * recipient form, `extKid` only with `kid` and not equal to it, `kem`
 * required with `pubkey` and refused with `kid`, `pubkey` of the KEM's
 * size, the names, and the lengths (OAS 7390-7397, 7450-7460).
 */
// implements: REQ-OPS-023, REQ-API-019
export function hpkeSealRequest(params: HpkeSealParams): HpkeSealRequest {
  if (typeof params !== 'object' || params === null) throw new HemValidationError('Invalid params: must be an object with a recipient and msg', { parameter: 'params' });
  const loose = params as { kid?: unknown; extKid?: unknown; pubkey?: unknown; kem?: unknown };
  const hasKid = loose.kid !== undefined;
  const hasPubkey = loose.pubkey !== undefined;
  if (hasKid && hasPubkey) throw new HemValidationError('Invalid pubkey: give exactly one recipient, kid (with extKid for X-Wing) or pubkey with kem, not both', { parameter: 'pubkey' });
  if (!hasKid && loose.extKid !== undefined) throw new HemValidationError('Invalid extKid: extKid needs kid (X-Wing: kid MLKEM768 and extKid CURVE25519)', { parameter: 'extKid' });
  if (!hasKid && !hasPubkey) throw new HemValidationError('Invalid kid: a recipient is required, kid (with extKid for X-Wing) or pubkey with kem', { parameter: 'kid' });
  const msg = validateMessage(params.msg, 'msg', { max: MAX_HPKE_MESSAGE_BYTES });
  let spec: OperationSpec;
  let pathParams: Record<string, string>;
  let body: Record<string, unknown>;
  let kem: HpkeKem | undefined;
  if (hasKid) {
    if (loose.kem !== undefined) throw new HemValidationError('Invalid kem: with kid the KEM comes from the key type; kem goes with pubkey only', { parameter: 'kem' });
    const { kid, extKid } = recipientKids(loose);
    if (extKid === undefined) {
      spec = CRYPTO_HPKE_SEAL;
      pathParams = { kid };
      body = { kid };
    } else {
      spec = CRYPTO_HPKE_SEAL_XWING;
      pathParams = { kid, ext_kid: extKid };
      body = { kid, ext_kid: extKid };
      kem = 'X-Wing';
    }
  } else {
    if (loose.kem === undefined) throw new HemValidationError('Invalid kem: required with pubkey, one of the HPKE KEMs', { parameter: 'kem' });
    if (!isOneOf(HPKE_KEMS, loose.kem)) throw new HemValidationError(`Invalid kem: must be one of ${HPKE_KEMS.join(', ')}`, { parameter: 'kem' });
    kem = loose.kem;
    const pubkey = loose.pubkey;
    const { publicKeyBytes, compressedPublicKeyBytes } = HPKE_KEM_PARAMETERS[kem];
    const sizes = compressedPublicKeyBytes === undefined ? [publicKeyBytes] : [publicKeyBytes, compressedPublicKeyBytes];
    if (!(pubkey instanceof Uint8Array) || !sizes.includes(pubkey.length)) {
      throw new HemValidationError(`Invalid pubkey: a ${kem} public key is ${sizes.join(' or ')} bytes`, { parameter: 'pubkey' });
    }
    spec = CRYPTO_HPKE_SEAL_PUBKEY;
    pathParams = {};
    body = { pubkey: bytesToBase64(pubkey), kem };
  }
  suiteChoice(params, body);
  contextFields(params, body);
  body['msg'] = bytesToBase64(msg);
  return { spec, params: pathParams, body, expected: { kem, single: hasKid && kem === undefined, kdf: params.kdf, aead: params.aead }, msgBytes: msg.length };
}

/** A checked open request. */
export interface HpkeOpenRequest {
  readonly spec: OperationSpec;
  readonly params: Readonly<Record<string, string>>;
  readonly body: Record<string, unknown>;
  readonly expected: HpkeExpectation;
  readonly ctBytes: number;
}

/**
 * The open request, checked before anything is sent: no seal parameters,
 * the key ids, the names, `info` and `aad`, `enc` 1..1568 bytes and `ct`
 * 17..2064 bytes (OAS 7500-7513, 12655-12690).
 */
// implements: REQ-OPS-024, REQ-API-019
export function hpkeOpenRequest(params: HpkeOpenParams): HpkeOpenRequest {
  if (typeof params !== 'object' || params === null) throw new HemValidationError('Invalid params: must be an object with kid, enc and ct', { parameter: 'params' });
  const loose = params as { pubkey?: unknown; kem?: unknown };
  // The device ignores them here (OAS 7500-7505); refused so that a seal's parameters are not reused by mistake.
  for (const parameter of ['pubkey', 'kem'] as const) {
    if (loose[parameter] !== undefined) throw new HemValidationError(`Invalid ${parameter}: a seal parameter; open takes the recipient key as kid (the KEM comes from its type)`, { parameter });
  }
  const { kid, extKid } = recipientKids(params);
  const body: Record<string, unknown> = extKid === undefined ? { kid } : { kid, ext_kid: extKid };
  suiteChoice(params, body);
  contextFields(params, body);
  const enc = params.enc as unknown;
  if (!(enc instanceof Uint8Array) || enc.length === 0 || enc.length > MAX_HPKE_ENC_BYTES) {
    throw new HemValidationError(`Invalid enc: must be the 1 to ${MAX_HPKE_ENC_BYTES}-byte encapsulated key of the seal`, { parameter: 'enc' });
  }
  const ct = params.ct as unknown;
  if (!(ct instanceof Uint8Array) || ct.length <= HPKE_TAG_BYTES || ct.length > MAX_HPKE_CIPHERTEXT_BYTES) {
    throw new HemValidationError(`Invalid ct: must be ${HPKE_TAG_BYTES + 1} to ${MAX_HPKE_CIPHERTEXT_BYTES} bytes, the ciphertext and its ${HPKE_TAG_BYTES}-byte tag`, { parameter: 'ct' });
  }
  body['enc'] = bytesToBase64(enc);
  body['ct'] = bytesToBase64(ct);
  return {
    spec: extKid === undefined ? CRYPTO_HPKE_OPEN : CRYPTO_HPKE_OPEN_XWING,
    params: extKid === undefined ? { kid } : { kid, ext_kid: extKid },
    body,
    expected: { kem: extKid === undefined ? undefined : 'X-Wing', single: extKid === undefined, kdf: params.kdf, aead: params.aead },
    ctBytes: ct.length,
  };
}

const SUITE_PATTERN = /^[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}$/;
const hex4 = (id: number): string => id.toString(16).padStart(4, '0');

/**
 * The suite fields of a reply (OAS 12624-12638): `mode` `base`, `suite`
 * `kkkk-dddd-aaaa` that names the reported KEM, KDF and AEAD, those three
 * from the lists, and the values the request implies or named. The errors
 * name the field, never its value.
 */
// implements: REQ-OPS-023, REQ-OPS-024
export function readHpkeSuite(spec: OperationSpec, r: ResponseObject, expected: HpkeExpectation): HpkeSuite {
  const fail = (what: string): HemProtocolError => new HemProtocolError(`${spec.name}: ${what}`, { operation: spec.name });
  if (r['mode'] !== 'base') throw fail('response field "mode" is not "base"');
  const suite = r['suite'];
  if (typeof suite !== 'string' || !SUITE_PATTERN.test(suite)) throw fail('response field "suite" is not kkkk-dddd-aaaa (four lower-case hex digits each)');
  const { kem, kdf, aead } = r;
  if (!isOneOf(HPKE_KEMS, kem)) throw fail(`response field "kem" is not one of ${HPKE_KEMS.join(', ')}`);
  if (!isOneOf(HPKE_KDFS, kdf)) throw fail(`response field "kdf" is not one of ${HPKE_KDFS.join(', ')}`);
  if (!isOneOf(HPKE_AEADS, aead)) throw fail(`response field "aead" is not one of ${HPKE_AEADS.join(', ')}`);
  if (suite !== `${hex4(HPKE_KEM_PARAMETERS[kem].id)}-${hex4(HPKE_KDF_IDS[kdf])}-${hex4(HPKE_AEAD_IDS[aead])}`) throw fail('response field "suite" does not hold the ids of "kem", "kdf" and "aead"');
  if (expected.kem !== undefined && kem !== expected.kem) throw fail(`response field "kem" is not ${expected.kem}, the KEM of the request`);
  if (expected.single && kem === 'X-Wing') throw fail('response field "kem" is X-Wing for a single recipient key');
  if (expected.kdf !== undefined && kdf !== expected.kdf) throw fail('response field "kdf" is not the kdf of the request');
  if (expected.aead !== undefined && aead !== expected.aead) throw fail('response field "aead" is not the aead of the request');
  return { mode: 'base', suite, kem, kdf, aead };
}

/** A base64 reply field of exactly `length` bytes; the error names the field and the sizes, never the value. */
// implements: REQ-API-009
export function readHpkeBytes(spec: OperationSpec, r: ResponseObject, field: string, length: number, what: string): Uint8Array {
  const value = r[field];
  let bytes: Uint8Array | undefined;
  try {
    bytes = typeof value === 'string' ? base64ToBytes(value) : undefined;
  } catch {
    bytes = undefined;
  }
  if (bytes === undefined) throw new HemProtocolError(`${spec.name}: response field "${field}" is not a base64 string`, { operation: spec.name });
  if (bytes.length !== length) throw new HemProtocolError(`${spec.name}: response field "${field}" is ${bytes.length} bytes, not ${length} (${what})`, { operation: spec.name });
  return bytes;
}
