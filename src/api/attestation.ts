/**
 * Attestation with a caller nonce and the signed attestation token of
 * firmware 1.3.1 (M4): the operation descriptions, the request rules and
 * the reply checks of `system.attestation({ nonce })` and
 * `system.attestationToken` (OAS 2690-2967, 8993-9006, 10745-11131).
 * Nothing here verifies a signature or a proof of possession.
 *
 * @packageDocumentation
 */
import { base64ToBytes, base64UrlToBytes, bytesToBase64, bytesToBase64Url } from '../codec/base64.js';
import { utf8Decode } from '../codec/utf8.js';
import { validateOptionalBytes, validateText } from '../codec/validate.js';
import { HemProtocolError, HemValidationError } from '../errors.js';
import { ANY_TOKEN, type OperationSpec, type ResponseObject, readString } from './core.js';

/** Fewest bytes of an attestation nonce (OAS 8996-8999, 10749-10757). @since M4 */
export const MIN_ATTESTATION_NONCE_BYTES = 32;
/** Most bytes of an attestation nonce (OAS 8996-8999, 10749-10757). @since M4 */
export const MAX_ATTESTATION_NONCE_BYTES = 64;
/** Longest `aud` of an attestation token, in printable ASCII characters (OAS 10758-10765). @since M4 */
export const MAX_ATTESTATION_AUD_LENGTH = 64;
/** Largest ECDH proof-of-possession `verifierEphPub`, in bytes (OAS 10794-10801). @since M4 */
export const MAX_ATTESTATION_EPH_PUB_BYTES = 70;
/** The ML-KEM ciphertext sizes of a KEM proof of possession: ML-KEM-512, -768, -1024 (OAS 10802-10808). @since M4 */
export const ATTESTATION_KEM_CIPHERTEXT_BYTES = Object.freeze([768, 1088, 1568] as const);
/**
 * The `enc` sizes of an HPKE proof of possession: X25519, X448, P-256,
 * P-384, P-521, ML-KEM-512, -768, -1024 (OAS 10809-10819).
 *
 * @since M4
 */
export const ATTESTATION_HPKE_ENC_BYTES = Object.freeze([32, 56, 65, 97, 133, 768, 1088, 1568] as const);

/**
 * `GET /api/system/config/attestation/{nonce}`: the attestation material
 * with a `genuine` bound to the caller's nonce. Same access as the
 * nonce-less form: any valid token on an initialised device, none on one
 * that is not (OAS 2896-2897, 2918).
 */
export const SYSTEM_ATTESTATION_NONCE: OperationSpec = {
  name: 'system.attestation',
  group: 'system',
  method: 'GET',
  path: '/api/system/config/attestation/{nonce}',
  // implements: REQ-AUTH-030, REQ-SYS-017 — any valid token; none on a device that is not initialised.
  scope: ANY_TOKEN,
  tlsOnly: false,
  required: ['genuine'],
  freshDevice: true,
};

/**
 * `POST /api/system/config/attestation` without `kid`: the device-only
 * token, any valid token on an initialised device and none on one that is
 * not, over HTTP too (OAS 252-257, 2707-2710, 289-296).
 */
export const SYSTEM_ATTESTATION_TOKEN: OperationSpec = {
  name: 'system.attestationToken',
  group: 'system',
  method: 'POST',
  path: '/api/system/config/attestation',
  // implements: REQ-AUTH-030, REQ-SYS-017
  scope: ANY_TOKEN,
  tlsOnly: false,
  required: ['attestation'],
  freshDevice: true,
  variant: 'device',
};

/**
 * `POST /api/system/config/attestation` with `kid`: a token for exactly
 * `keymgmt:use:<kid>` with the hex case as sent, a role other than `M`, and
 * HTTPS — 418 over plain HTTP (OAS 286, 292-294, 2711-2714). A device that
 * is not initialised answers 403 (OAS 2709-2710), so there is no tokenless
 * form; the login for the scope already fails there with 409 (OAS 643-645,
 * 716), before the attestation request.
 */
export const SYSTEM_ATTESTATION_TOKEN_KEY: OperationSpec = {
  name: 'system.attestationToken',
  group: 'system',
  method: 'POST',
  path: '/api/system/config/attestation',
  // implements: REQ-SYS-037, REQ-AUTH-005
  scope: 'keymgmt:use:{kid}',
  // implements: REQ-NET-003 — the key attestation is the one system call that is TLS-only, and only with a kid.
  tlsOnly: true,
  required: ['attestation'],
  variant: 'kid',
};

/** Operations of this module. */
export const ATTESTATION_OPERATIONS: readonly OperationSpec[] = [SYSTEM_ATTESTATION_NONCE, SYSTEM_ATTESTATION_TOKEN, SYSTEM_ATTESTATION_TOKEN_KEY];

/**
 * The proof-of-possession arguments of {@link AttestationTokenParams.pop}
 * (`SystemAttestationPopArgs`, OAS 10784-10819). `{}` asks for a
 * signature proof; at most one member may be given. Which method a key
 * takes (OAS 2734-2748):
 *
 * | Key | Member | Reply `pop` |
 * |---|---|---|
 * | `SECP256R1`, `SECP384R1`, `SECP521R1`, `SECP256K1` with `ExDSA` | none (`{}`) | `signature` (raw `r \|\| s`) |
 * | `SECP*` with `ECDH` (also `ECDH_RAW`) | `verifierEphPub`: SEC1 compressed, 33 / 49 / 67 bytes | `mac` |
 * | `CURVE25519`, `CURVE448` | `verifierEphPub`: raw, 32 / 56 bytes | `mac` |
 * | `ED25519`, `ED448` | none (`{}`) | `signature` (pure EdDSA) |
 * | `MLDSA44`, `MLDSA65`, `MLDSA87` | none (`{}`) | `signature` (pure ML-DSA, empty context) |
 * | `MLKEM512`, `MLKEM768`, `MLKEM1024` | `ciphertext`: 768 / 1088 / 1568 bytes | `mac` |
 * | a key with the `HPKE` mode | `enc` only | `export` (HPKE `Export("pop", 32)`) |
 *
 * A public-key-only import, a symmetric key or an unknown `kid` has no
 * proof: the device answers 400. Each member is checked before sending
 * against what the device accepts for any key; whether it fits this key is
 * the device's 400.
 *
 * @since M4
 */
export interface AttestationPopArgs {
  /**
   * ECDH proof: the verifier's ephemeral public key on the key's curve
   * (`verifier_eph_pub`), 1 to {@link MAX_ATTESTATION_EPH_PUB_BYTES} bytes.
   * Omit for none; an empty value is refused.
   */
  verifierEphPub?: Uint8Array | undefined;
  /**
   * KEM proof: an ML-KEM ciphertext encapsulated to the key (`ciphertext`),
   * one of {@link ATTESTATION_KEM_CIPHERTEXT_BYTES} bytes long. Omit for
   * none; an empty value is refused.
   */
  ciphertext?: Uint8Array | undefined;
  /**
   * HPKE proof: the `enc` of an export-only HPKE context the verifier set up
   * to the key (`enc`), one of {@link ATTESTATION_HPKE_ENC_BYTES} bytes
   * long. Omit for none; an empty value is refused.
   */
  enc?: Uint8Array | undefined;
}

/** Input of {@link SystemApi.attestationToken} (`SystemAttestationPostBody`, OAS 10745-10782). @since M4 */
export interface AttestationTokenParams {
  /**
   * The verifier's challenge, {@link MIN_ATTESTATION_NONCE_BYTES} to
   * {@link MAX_ATTESTATION_NONCE_BYTES} bytes; sent as padded standard
   * base64 and returned in the payload's `nonce` claim.
   */
  nonce: Uint8Array;
  /** The verifier's identifier, 1 to {@link MAX_ATTESTATION_AUD_LENGTH} printable ASCII characters; returned in the `aud` claim. */
  aud: string;
  /**
   * The stored key to describe, 32 hexadecimal characters, sent and put in
   * the token scope as given (the device compares the hex case). Needs
   * HTTPS and a token for `keymgmt:use:<kid>`.
   */
  kid?: string | undefined;
  /** Add the key's `label` and `descr` to the key block (`include_metadata`); only with `kid`. */
  includeMetadata?: boolean | undefined;
  /** Ask for a proof of possession of the key's private part (`pop_args`); only with `kid`. */
  pop?: AttestationPopArgs | undefined;
}

/** The decoded JOSE header of an attestation token (`SystemAttestationJwtHeader`, OAS 10834-10877). @since M4 */
export interface AttestationTokenHeader {
  /** `ES256`. */
  readonly alg: string;
  /** `encedo-attest+jwt`. */
  readonly typ: string;
  /** Lowercase hex SHA-1 of the signing public key `04 \|\| X \|\| Y`: the SKID of the device certificate (PPA) or of the EPA attestation key. */
  readonly kid: string;
  /**
   * The signing public key as a JSON Web Key (`kty` `EC`, `crv` `P-256`,
   * `x` and `y` base64url), as sent — the form
   * `crypto.subtle.importKey('jwk', …)` takes.
   */
  readonly jwk: AttestationJwk;
}

/** The signing key of an attestation token, a P-256 JSON Web Key (RFC 7517 / 7518). @since M4 */
export interface AttestationJwk {
  readonly kty: string;
  readonly crv: string;
  /** base64url (no padding) of the 32-byte X coordinate. */
  readonly x: string;
  /** base64url (no padding) of the 32-byte Y coordinate. */
  readonly y: string;
}

/** The device block of an attestation token (`SystemAttestationDevice`, OAS 10952-10988). @since M4 */
export interface AttestationDevice {
  /** Hardware: `PPA rev 2.2`, `EPA rev 1.0 @<slot>` or `devboard`. */
  readonly hwv: string;
  /** Firmware name from the firmware footer. */
  readonly fwv: string;
  /** Bootloader name from the bootloader footer. */
  readonly blv: string;
  /** `hard`: signed inside the PPA secure element; `soft`: an EPA, signed with the derived attestation key. */
  readonly assurance: string;
  /** 0 = Common Criteria mode; a set bit = that self-test disabled (`cc_mode`). */
  readonly ccMode: number;
  /** The device policies that are on (as in `system.config`); unknown names pass through. */
  readonly policy: readonly string[];
  /** CIDv1 of the firmware release (`fw_cid`); production builds only. */
  readonly fwCid?: string;
  /** CIDv1 of the bootloader release (`bl_cid`), when the bootloader footer carries one. */
  readonly blCid?: string;
}

/** The login context of the bearer token the request carried (`SystemAttestationAuth`, OAS 10989-11040). @since M4 */
export interface AttestationAuth {
  /** Version of the login context: 1. */
  readonly v: number;
  /** The token's `iat`, Unix seconds; absent when the token has none. */
  readonly iat?: number;
  /** Seconds since the login started, by the device uptime; absent when unknown. */
  readonly age?: number;
  /** `pwd` (passphrase login) or `ext` (paired authenticator app). */
  readonly mth: string;
  /** `ext` only: lowercase hex KID of the paired authenticator. */
  readonly akid?: string;
  /** `ext` only: the authenticator app's context object, as the app sealed it. */
  readonly actx?: Readonly<Record<string, unknown>>;
  /** The request `Origin` at login, when there was one of at most 128 characters. */
  readonly org?: string;
  /** `true` when the `trusted_ts` policy is on and the clock is set: `iat` and `exp` come from a trusted clock. */
  readonly tts: boolean;
}

/** The public key of a key block. @since M4 */
export interface AttestationKeyPublicKey {
  /** NIST curves SEC1 compressed; X25519, X448, Ed25519, Ed448 raw; ML-KEM and ML-DSA raw (`primary`). */
  readonly primary: Uint8Array;
  /** `ED25519` with the `ECDH` mode only: the derived raw X25519 public key (`derived`). */
  readonly derived?: Uint8Array;
}

/** The key block of an attestation token (`SystemAttestationKey`, OAS 11041-11112). @since M4 */
export interface AttestationKey {
  /** Lowercase hex KID. */
  readonly kid: string;
  /** Key type, as in key creation (`SECP256R1`, `AES256`, …); unknown names pass through. */
  readonly type: string;
  /** Asymmetric keys only. */
  readonly pubkey?: AttestationKeyPublicKey;
  /** `ExDSA`, `ECDH`, `ECDH_RAW`, `HPKE`, `MLDSA`, `MLKEM`, `HMAC`, `OTP`, `AES`; unknown names pass through. */
  readonly modes: readonly string[];
  readonly properties: {
    /** Asymmetric keys only: `false` for a public-key-only import. */
    readonly privatekey?: boolean;
    /** `true` when not generated inside the HEM from its TRNG (derived or imported). */
    readonly derived: boolean;
  };
  /** Creation time, Unix seconds. */
  readonly created: number;
  /** Last update, Unix seconds. */
  readonly updated: number;
  /** With `includeMetadata` only. */
  readonly label?: string;
  /** With `includeMetadata` and a non-empty description only. */
  readonly descr?: Uint8Array;
}

/** The proof of possession of an attestation token: exactly one member, by the method (`SystemAttestationPop`, OAS 11113-11131). @since M4 */
export interface AttestationPop {
  /** Signature proof: ECDSA raw `r \|\| s`, pure EdDSA or pure ML-DSA over the canonical input. */
  readonly signature?: Uint8Array;
  /** ECDH or KEM proof: HMAC-SHA256, 32 bytes. */
  readonly mac?: Uint8Array;
  /** HPKE proof: `Export("pop", 32)`, 32 bytes. */
  readonly export?: Uint8Array;
}

/** The decoded payload of an attestation token (`SystemAttestationJwtPayload`, OAS 10879-10951). @since M4 */
export interface AttestationTokenPayload {
  /** `https://attest.encedo.com`. */
  readonly iss: string;
  /** The request `aud`. */
  readonly aud: string;
  /** Device clock when the payload was started, Unix seconds (seconds since power-up before the clock is set; see `auth.tts`). */
  readonly iat: number;
  /** `iat + 300`. */
  readonly exp: number;
  /** The request nonce, decoded from the claim (standard base64 in the token). */
  readonly nonce: Uint8Array;
  /** Random UUID v4. */
  readonly jti: string;
  readonly device: AttestationDevice;
  /** The login context; absent on a device that is not initialised, called without a token. */
  readonly auth?: AttestationAuth;
  /** With `kid`, when the key exists and is not a system record. */
  readonly key?: AttestationKey;
  /** With `pop`. */
  readonly pop?: AttestationPop;
}

/** Result of {@link SystemApi.attestationToken}. @since M4 */
export interface AttestationToken {
  /** The compact JWS exactly as the device sent it, `<header>.<payload>.<signature>` in base64url. */
  readonly token: string;
  readonly header: AttestationTokenHeader;
  readonly payload: AttestationTokenPayload;
  /** The ES256 signature, raw `r \|\| s`, over the ASCII bytes of `<header>.<payload>`; not verified. */
  readonly signature: Uint8Array;
}

function invalid(parameter: string, problem: string): never {
  throw new HemValidationError(`Invalid ${parameter}: ${problem}`, { parameter });
}

const KID = /^[0-9a-fA-F]{32}$/;

/** An attestation nonce: 32 to 64 bytes (OAS 8996-8999, 10749-10757). */
// implements: REQ-SYS-036, REQ-SYS-037
export function validateAttestationNonce(nonce: unknown, parameter = 'nonce'): Uint8Array {
  if (!(nonce instanceof Uint8Array)) invalid(parameter, 'must be a Uint8Array');
  if (nonce.length < MIN_ATTESTATION_NONCE_BYTES || nonce.length > MAX_ATTESTATION_NONCE_BYTES) {
    invalid(parameter, `must be ${MIN_ATTESTATION_NONCE_BYTES} to ${MAX_ATTESTATION_NONCE_BYTES} bytes`);
  }
  return nonce;
}

/** The path segment of a nonce: base64url without padding, 43 to 86 characters (OAS 373-376, 8993-9006). */
// implements: REQ-SYS-036, REQ-API-004
export function attestationNonceSegment(nonce: unknown): string {
  return bytesToBase64Url(validateAttestationNonce(nonce));
}

const B64 = '[A-Za-z0-9+/]+={0,2}';
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The `genuine` of a nonce-bound attestation reply: `<nonce>.<SKID>.<TS>.<SIG>`
 * with the nonce exactly as sent (OAS 2895-2903, 10736-10743). A token for
 * another nonce, or without its four non-empty segments, is a protocol error.
 */
// implements: REQ-SYS-036
export function readNonceGenuine(spec: OperationSpec, reply: ResponseObject, segment: string): string {
  const genuine = readString(spec, reply, 'genuine');
  if (genuine.split('.')[0] !== segment) {
    throw new HemProtocolError(`${spec.name}: response field "genuine" is not bound to the nonce sent: its first segment differs`, { operation: spec.name });
  }
  if (!new RegExp(`^${escapeRegExp(segment)}\\.${B64}\\.${B64}\\.${B64}$`).test(genuine)) {
    throw new HemProtocolError(`${spec.name}: response field "genuine" is not a token of four segments <nonce>.<SKID>.<TS>.<SIG>`, { operation: spec.name });
  }
  return genuine;
}

/** The members of `value`, refusing any other one by name. */
function members(value: unknown, parameter: string, allowed: readonly string[], shape: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value) || value instanceof Uint8Array) invalid(parameter, `must be ${shape}`);
  const m = value as Record<string, unknown>;
  const extra = Object.keys(m).find((k) => !allowed.includes(k) && m[k] !== undefined);
  if (extra !== undefined) invalid(parameter === 'params' ? extra : `${parameter}.${extra}`, `is not part of ${shape}`);
  return m;
}

/** An optional proof member: absent, or non-empty bytes (REQ-API-019) whose length passes `fits`. */
function popMember(value: unknown, parameter: string, fits: (n: number) => boolean, rule: string): string | undefined {
  const bytes = validateOptionalBytes(value, parameter);
  if (bytes === undefined) return undefined;
  if (!fits(bytes.length)) invalid(parameter, rule);
  return bytesToBase64(bytes);
}

/** The wire `pop_args`: `{}` for a signature proof, otherwise its one member (OAS 10784-10819). */
// implements: REQ-SYS-037, REQ-API-019
function popArgs(pop: unknown): Record<string, string> {
  const m = members(pop, 'pop', ['verifierEphPub', 'ciphertext', 'enc'], '{verifierEphPub?, ciphertext?, enc?}');
  const out: Record<string, string> = {};
  const eph = popMember(m['verifierEphPub'], 'pop.verifierEphPub', (n) => n <= MAX_ATTESTATION_EPH_PUB_BYTES, `must be 1 to ${MAX_ATTESTATION_EPH_PUB_BYTES} bytes`);
  const ct = popMember(m['ciphertext'], 'pop.ciphertext', (n) => (ATTESTATION_KEM_CIPHERTEXT_BYTES as readonly number[]).includes(n), `must be ${ATTESTATION_KEM_CIPHERTEXT_BYTES.join(', ')} bytes (an ML-KEM-512, -768 or -1024 ciphertext)`);
  const enc = popMember(m['enc'], 'pop.enc', (n) => (ATTESTATION_HPKE_ENC_BYTES as readonly number[]).includes(n), `must be ${ATTESTATION_HPKE_ENC_BYTES.join(', ')} bytes (the enc of an HPKE KEM)`);
  if (eph !== undefined) out['verifier_eph_pub'] = eph;
  if (ct !== undefined) out['ciphertext'] = ct;
  if (enc !== undefined) out['enc'] = enc;
  // At most one method (OAS 2735-2736, 10788-10789): the device answers 400 for two.
  if (Object.keys(out).length > 1) invalid('pop', 'takes at most one of verifierEphPub, ciphertext and enc; {} asks for a signature proof');
  return out;
}

/** The request of an attestation token: its operation, the `kid` for the scope, and the body (OAS 10745-10819). */
// implements: REQ-SYS-037, REQ-API-004, REQ-API-019, REQ-API-020
export function attestationTokenRequest(params: unknown): { spec: OperationSpec; kid: string | undefined; body: Record<string, unknown> } {
  const p = members(params, 'params', ['nonce', 'aud', 'kid', 'includeMetadata', 'pop'], '{nonce, aud, kid?, includeMetadata?, pop?}');
  const body: Record<string, unknown> = { nonce: bytesToBase64(validateAttestationNonce(p['nonce'])) };
  body['aud'] = validateText(p['aud'], 'aud', { min: 1, max: MAX_ATTESTATION_AUD_LENGTH, printable: true });
  const kid = p['kid'];
  if (kid !== undefined) {
    // Kept as given: the device compares the token scope with the kid as sent, hex case included (OAS 286, 2711-2713).
    if (typeof kid !== 'string' || !KID.test(kid)) invalid('kid', 'must be exactly 32 hexadecimal characters');
    body['kid'] = kid;
  }
  if (p['includeMetadata'] !== undefined) {
    if (typeof p['includeMetadata'] !== 'boolean') invalid('includeMetadata', 'must be a boolean');
    if (kid === undefined) invalid('includeMetadata', 'describes the key block and needs kid');
    body['include_metadata'] = p['includeMetadata'];
  }
  if (p['pop'] !== undefined) {
    // pop_args without kid is 400 (OAS 10787).
    if (kid === undefined) invalid('pop', 'is a proof of possession of the key and needs kid');
    body['pop_args'] = popArgs(p['pop']);
  }
  return { spec: kid === undefined ? SYSTEM_ATTESTATION_TOKEN : SYSTEM_ATTESTATION_TOKEN_KEY, kid: kid as string | undefined, body };
}

// ----- the reply: a compact JWS, decoded but not verified -----

const JWS = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

/** Reads the claims of one decoded JWS part, naming the claim path in errors. */
class Claims {
  readonly #spec: OperationSpec;
  readonly #part: string;

  constructor(spec: OperationSpec, part: string) {
    this.#spec = spec;
    this.#part = part;
  }

  fail(path: string, problem: string): never {
    throw new HemProtocolError(`${this.#spec.name}: attestation token ${this.#part} claim "${path}" ${problem}`, { operation: this.#spec.name });
  }

  #get(object: ResponseObject, path: string, name: string, required: boolean): unknown {
    const value = object[name];
    if ((value === undefined || value === null) && required) this.fail(path, 'is missing');
    return value === null ? undefined : value;
  }

  object(object: ResponseObject, path: string, name: string, required: true): ResponseObject;
  object(object: ResponseObject, path: string, name: string, required: false): ResponseObject | undefined;
  object(object: ResponseObject, path: string, name: string, required: boolean): ResponseObject | undefined {
    const value = this.#get(object, path, name, required);
    if (value === undefined) return undefined;
    if (typeof value !== 'object' || Array.isArray(value)) this.fail(path, 'is not an object');
    return value as ResponseObject;
  }

  string(object: ResponseObject, path: string, name: string, required: boolean): string | undefined {
    const value = this.#get(object, path, name, required);
    if (value !== undefined && typeof value !== 'string') this.fail(path, 'is not a string');
    return value as string | undefined;
  }

  integer(object: ResponseObject, path: string, name: string, required: boolean): number | undefined {
    const value = this.#get(object, path, name, required);
    if (value !== undefined && (typeof value !== 'number' || !Number.isInteger(value))) this.fail(path, 'is not an integer');
    return value as number | undefined;
  }

  boolean(object: ResponseObject, path: string, name: string, required: boolean): boolean | undefined {
    const value = this.#get(object, path, name, required);
    if (value !== undefined && typeof value !== 'boolean') this.fail(path, 'is not a boolean');
    return value as boolean | undefined;
  }

  strings(object: ResponseObject, path: string, name: string): readonly string[] {
    const value = this.#get(object, path, name, true);
    if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) this.fail(path, 'is not an array of strings');
    return Object.freeze([...(value as string[])]);
  }

  bytes(object: ResponseObject, path: string, name: string, required: boolean): Uint8Array | undefined {
    const text = this.string(object, path, name, required);
    if (text === undefined) return undefined;
    try {
      return base64ToBytes(text);
    } catch {
      return this.fail(path, 'is not valid base64');
    }
  }
}

/** Copy the defined entries of `values` into a new object. */
function defined<T extends object>(values: T): T {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as T;
}

/** One base64url part of the JWS as a JSON object. */
function jsonPart(spec: OperationSpec, segment: string, part: string): ResponseObject {
  let parsed: unknown;
  try {
    parsed = JSON.parse(utf8Decode(base64UrlToBytes(segment)));
  } catch (error) {
    throw new HemProtocolError(`${spec.name}: the attestation token ${part} is not base64url JSON`, { operation: spec.name, cause: error });
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new HemProtocolError(`${spec.name}: the attestation token ${part} is not a JSON object`, { operation: spec.name });
  }
  return parsed as ResponseObject;
}

function readHeader(spec: OperationSpec, h: ResponseObject): AttestationTokenHeader {
  const c = new Claims(spec, 'header');
  const jwk = c.object(h, 'jwk', 'jwk', true);
  return {
    alg: c.string(h, 'alg', 'alg', true) as string,
    typ: c.string(h, 'typ', 'typ', true) as string,
    kid: c.string(h, 'kid', 'kid', true) as string,
    jwk: {
      kty: c.string(jwk, 'jwk.kty', 'kty', true) as string,
      crv: c.string(jwk, 'jwk.crv', 'crv', true) as string,
      x: c.string(jwk, 'jwk.x', 'x', true) as string,
      y: c.string(jwk, 'jwk.y', 'y', true) as string,
    },
  };
}

function readDevice(c: Claims, d: ResponseObject): AttestationDevice {
  return defined<AttestationDevice>({
    hwv: c.string(d, 'device.hwv', 'hwv', true),
    fwv: c.string(d, 'device.fwv', 'fwv', true),
    blv: c.string(d, 'device.blv', 'blv', true),
    assurance: c.string(d, 'device.assurance', 'assurance', true),
    ccMode: c.integer(d, 'device.cc_mode', 'cc_mode', true),
    policy: c.strings(d, 'device.policy', 'policy'),
    fwCid: c.string(d, 'device.fw_cid', 'fw_cid', false),
    blCid: c.string(d, 'device.bl_cid', 'bl_cid', false),
  } as AttestationDevice);
}

function readAuth(c: Claims, a: ResponseObject): AttestationAuth {
  return defined<AttestationAuth>({
    v: c.integer(a, 'auth.v', 'v', true),
    iat: c.integer(a, 'auth.iat', 'iat', false),
    age: c.integer(a, 'auth.age', 'age', false),
    mth: c.string(a, 'auth.mth', 'mth', true),
    akid: c.string(a, 'auth.akid', 'akid', false),
    actx: c.object(a, 'auth.actx', 'actx', false),
    org: c.string(a, 'auth.org', 'org', false),
    tts: c.boolean(a, 'auth.tts', 'tts', true),
  } as AttestationAuth);
}

function readKey(c: Claims, k: ResponseObject): AttestationKey {
  const pub = c.object(k, 'key.pubkey', 'pubkey', false);
  const properties = c.object(k, 'key.properties', 'properties', true);
  return defined<AttestationKey>({
    kid: c.string(k, 'key.kid', 'kid', true),
    type: c.string(k, 'key.type', 'type', true),
    pubkey:
      pub === undefined
        ? undefined
        : defined<AttestationKeyPublicKey>({
            primary: c.bytes(pub, 'key.pubkey.primary', 'primary', true),
            derived: c.bytes(pub, 'key.pubkey.derived', 'derived', false),
          } as AttestationKeyPublicKey),
    modes: c.strings(k, 'key.modes', 'modes'),
    properties: defined({
      privatekey: c.boolean(properties, 'key.properties.privatekey', 'privatekey', false),
      derived: c.boolean(properties, 'key.properties.derived', 'derived', true) as boolean,
    }),
    created: c.integer(k, 'key.created', 'created', true),
    updated: c.integer(k, 'key.updated', 'updated', true),
    label: c.string(k, 'key.label', 'label', false),
    descr: c.bytes(k, 'key.descr', 'descr', false),
  } as AttestationKey);
}

function readPop(c: Claims, p: ResponseObject): AttestationPop {
  return defined<AttestationPop>({
    signature: c.bytes(p, 'pop.signature', 'signature', false),
    mac: c.bytes(p, 'pop.mac', 'mac', false),
    export: c.bytes(p, 'pop.export', 'export', false),
  } as AttestationPop);
}

function readPayload(spec: OperationSpec, p: ResponseObject): AttestationTokenPayload {
  const c = new Claims(spec, 'payload');
  const auth = c.object(p, 'auth', 'auth', false);
  const key = c.object(p, 'key', 'key', false);
  const pop = c.object(p, 'pop', 'pop', false);
  return defined<AttestationTokenPayload>({
    iss: c.string(p, 'iss', 'iss', true),
    aud: c.string(p, 'aud', 'aud', true),
    iat: c.integer(p, 'iat', 'iat', true),
    exp: c.integer(p, 'exp', 'exp', true),
    nonce: c.bytes(p, 'nonce', 'nonce', true),
    jti: c.string(p, 'jti', 'jti', true),
    device: readDevice(c, c.object(p, 'device', 'device', true)),
    auth: auth === undefined ? undefined : readAuth(c, auth),
    key: key === undefined ? undefined : readKey(c, key),
    pop: pop === undefined ? undefined : readPop(c, pop),
  } as AttestationTokenPayload);
}

/**
 * The attestation token of a reply: the compact JWS verbatim, its header
 * and payload decoded with every claim the reference marks as required, and
 * the signature bytes (OAS 10821-11131). Neither the signature nor the
 * proof is verified.
 */
// implements: REQ-SYS-037, REQ-API-004, REQ-API-006
export function readAttestationToken(spec: OperationSpec, reply: ResponseObject): AttestationToken {
  const token = readString(spec, reply, 'attestation');
  if (!JWS.test(token)) {
    throw new HemProtocolError(`${spec.name}: response field "attestation" is not a compact JWS of three base64url segments`, { operation: spec.name });
  }
  const [h, p, s] = token.split('.') as [string, string, string];
  let signature: Uint8Array;
  try {
    signature = base64UrlToBytes(s);
  } catch (error) {
    throw new HemProtocolError(`${spec.name}: the attestation token signature is not canonical base64url`, { operation: spec.name, cause: error });
  }
  return { token, header: readHeader(spec, jsonPart(spec, h, 'header')), payload: readPayload(spec, jsonPart(spec, p, 'payload')), signature };
}
