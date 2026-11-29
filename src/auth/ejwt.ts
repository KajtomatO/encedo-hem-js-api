/**
 * Login key derivation and the login proof (eJWT) of the passphrase flow.
 *
 * ARCHITECTURE.md §5.1, from https://github.com/KajtomatO/encedo-hem-c-api:
 * PBKDF2-HMAC-SHA256 (600 000 iterations, 32 bytes, salt = the challenge
 * `eid` text) gives the X25519 private key; X25519 with the challenge `spk`
 * gives the HMAC key that signs the proof.
 *
 * @packageDocumentation
 */
import { base64ToBytes, bytesToBase64, bytesToBase64Url } from '../codec/base64.js';
import { utf8Encode } from '../codec/utf8.js';
import { HemProtocolError } from '../errors.js';
import { hmacSha256, importX25519PrivateKey, pbkdf2Sha256, x25519, x25519PublicKey } from '../crypto/webcrypto.js';

/** PBKDF2 iteration count of the login derivation. */
export const PBKDF2_ITERATIONS = 600_000;
/** Length of the derived X25519 private key, in bytes. */
export const DERIVED_KEY_BYTES = 32;

/** The fixed eJWT header. */
export const EJWT_HEADER = '{"ecdh":"x25519","alg":"HS256","typ":"JWT"}';
const EJWT_HEADER_SEGMENT = bytesToBase64Url(utf8Encode(EJWT_HEADER));

/** A derived login key, bound to the challenge `eid` it was derived for. */
export interface LoginKey {
  /** Non-extractable X25519 private key. */
  readonly privateKey: CryptoKey;
  /** Matching public key, 32 bytes. */
  readonly publicKey: Uint8Array;
  /** The challenge `eid` used as the salt. */
  readonly eid: string;
}

/** Claims of a login proof, apart from `iss`, which comes from the key. */
export interface ProofClaims {
  /** The challenge `jti`. */
  readonly jti: string;
  /** The challenge `spk` text, verbatim; becomes `aud` and is the X25519 peer key. */
  readonly spk: string;
  /** Requested token expiry, Unix seconds. */
  readonly exp: number;
  /** Issue time, Unix seconds. */
  readonly iat: number;
  /**
   * Requested token scope: a string for one value, an array for a scope set
   * (firmware 1.3.1, OAS 9209-9226); the claim keeps the type given.
   */
  readonly scope: string | readonly string[];
}

/**
 * Derive the login key from the passphrase: PBKDF2-HMAC-SHA256 over the
 * passphrase's UTF-8 bytes (not normalised), salted with the UTF-8 bytes of
 * the `eid` text exactly as received (not its base64-decoded bytes).
 */
// implements: REQ-AUTH-003
export async function deriveLoginKey(passphrase: string, eid: string): Promise<LoginKey> {
  const seed = await pbkdf2Sha256(utf8Encode(passphrase), utf8Encode(eid), PBKDF2_ITERATIONS, DERIVED_KEY_BYTES);
  try {
    const privateKey = await importX25519PrivateKey(seed, false);
    const publicKey = await x25519PublicKey(privateKey);
    return { privateKey, publicKey, eid };
  } finally {
    seed.fill(0);
  }
}

function requireInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value)) throw new RangeError(`eJWT claim ${name} must be an integer`);
}

/**
 * Build the login proof: `<header>.<claims>.<tag>`, each base64url without
 * padding. Claims are compact JSON in the order jti, aud, exp, iat, iss,
 * scope; the tag is HMAC-SHA256 keyed with X25519(private key, spk). A
 * one-value scope is the JSON string of REQ-AUTH-002's vector; a set is a
 * JSON array of its values in the order given.
 */
// implements: REQ-AUTH-002, REQ-AUTH-029
export async function buildLoginProof(key: LoginKey, claims: ProofClaims): Promise<string> {
  requireInteger(claims.exp, 'exp');
  requireInteger(claims.iat, 'iat');
  // JSON.stringify keeps insertion order, adds no whitespace and does not escape '/'.
  const payload = JSON.stringify({
    jti: claims.jti,
    aud: claims.spk,
    exp: claims.exp,
    iat: claims.iat,
    iss: bytesToBase64(key.publicKey),
    scope: claims.scope,
  });
  return signEjwt(key, claims.spk, payload);
}

/** Claims of a provisioning JWT, apart from `iss`, which comes from the master key. */
export interface InitClaims {
  /** The provisioning challenge `jti`. */
  readonly jti: string;
  /** The challenge `spk` text, verbatim; becomes `aud` and is the X25519 peer key. */
  readonly spk: string;
  /** The challenge `exp`, Unix seconds. */
  readonly exp: number;
  /** Issue time, Unix seconds. */
  readonly iat: number;
  /** The initial configuration (`cfg`), with the two public keys already in it. */
  readonly cfg: Readonly<Record<string, unknown>>;
}

/**
 * Build the provisioning JWT: the login proof's header and signature, the
 * claims `jti`, `aud`, `exp`, `iat`, `iss` (the master public key) and
 * `cfg`, signed with X25519(master private key, spk) — the layout Encedo
 * Manager sends and the C client confirmed on a device. Firmware 1.3.1
 * requires `iss`, `jti` and `cfg`, checks `exp` when present and ignores
 * `aud` and `iat` (OAS 9516-9541), which are kept as Encedo Manager sends them.
 */
// implements: REQ-AUTH-022
export async function buildInitProof(masterKey: LoginKey, claims: InitClaims): Promise<string> {
  requireInteger(claims.exp, 'exp');
  requireInteger(claims.iat, 'iat');
  const payload = JSON.stringify({ jti: claims.jti, aud: claims.spk, exp: claims.exp, iat: claims.iat, iss: bytesToBase64(masterKey.publicKey), cfg: claims.cfg });
  return signEjwt(masterKey, claims.spk, payload);
}

/** `<header>.<payload>.<tag>`, each base64url without padding; the tag is HMAC-SHA256 keyed with X25519(key, spk). */
async function signEjwt(key: LoginKey, spk: string, payload: string): Promise<string> {
  let peer: Uint8Array;
  try {
    peer = base64ToBytes(spk, 'challenge spk');
  } catch (error) {
    throw new HemProtocolError('Login challenge has an invalid spk', { cause: error });
  }
  if (peer.length !== 32) throw new HemProtocolError('Login challenge spk is not a 32-byte X25519 key');
  const signingInput = `${EJWT_HEADER_SEGMENT}.${bytesToBase64Url(utf8Encode(payload))}`;
  const secret = await x25519(key.privateKey, peer);
  try {
    const tag = await hmacSha256(secret, utf8Encode(signingInput));
    return `${signingInput}.${bytesToBase64Url(tag)}`;
  } finally {
    secret.fill(0);
  }
}

/**
 * The `userkey_hmac` of a user-key change: HMAC-SHA256 over the decoded
 * configuration nonce, keyed with X25519(new private key, `spk`) followed
 * by X25519(current private key, `spk`) — 64 bytes, the proof a user-role
 * token needs — or, without a current key (a master-role token, the
 * recovery of a forgotten passphrase), X25519(new private key, `spk`)
 * alone, 32 bytes (OAS 2247-2255, 10619-10627). Every shared secret and the
 * combined key are zeroed before this returns.
 */
// implements: REQ-SYS-013
export async function buildUserKeyProof(newKey: LoginKey, currentKey: LoginKey | null, spk: Uint8Array, nonce: Uint8Array): Promise<Uint8Array> {
  const secrets: Uint8Array[] = [];
  let key: Uint8Array | undefined;
  try {
    secrets.push(await x25519(newKey.privateKey, spk));
    if (currentKey !== null) secrets.push(await x25519(currentKey.privateKey, spk));
    key = new Uint8Array(secrets.reduce((length, secret) => length + secret.length, 0));
    let offset = 0;
    for (const secret of secrets) {
      key.set(secret, offset);
      offset += secret.length;
    }
    return await hmacSha256(key, nonce);
  } finally {
    for (const secret of secrets) secret.fill(0);
    key?.fill(0);
  }
}
