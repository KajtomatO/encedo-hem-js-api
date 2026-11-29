/**
 * The peer public key of an ECDH-based operation: a key stored on the device
 * or raw public-key bytes.
 *
 * @packageDocumentation
 */
import { bytesToBase64 } from '../codec/base64.js';
import { validateKid } from '../codec/validate.js';
import { HemValidationError } from '../errors.js';

/**
 * Largest raw peer public key of the agreed-key modes, in bytes: the wire
 * limit of `pubkey` (OAS 11650-11660); a longer value is 400 before the
 * operation. The device then wants the exact length of the curve of `kid`.
 */
export const MAX_PEER_PUBKEY_BYTES = 70;

/**
 * A peer public key: either the id of a public key stored on the device
 * (`extKid`, sent as `ext_kid`) or the raw public key (`pubkey`: compressed
 * X9.63 for `SECP*` keys, raw bytes for the others). Exactly one of the two.
 */
export type KeyPeer = { readonly extKid: string; readonly pubkey?: undefined } | { readonly pubkey: Uint8Array; readonly extKid?: undefined };

/**
 * Raw public-key bytes: a non-empty `Uint8Array`, of exactly `bytes` bytes
 * when given (the key import takes one exact length per type,
 * OAS 5021-5031). Without `bytes` no limit of the library's own applies
 * beyond the request body limit.
 */
// implements: REQ-KEY-008, REQ-KEY-009
export function validatePubkey(value: unknown, parameter = 'pubkey', { bytes, max }: { bytes?: number; max?: number } = {}): Uint8Array {
  if (!(value instanceof Uint8Array)) throw new HemValidationError(`Invalid ${parameter}: must be a Uint8Array`, { parameter });
  if (value.length === 0) throw new HemValidationError(`Invalid ${parameter}: must not be empty`, { parameter });
  if (bytes !== undefined && value.length !== bytes) throw new HemValidationError(`Invalid ${parameter}: must be exactly ${bytes} bytes for this key type (is ${value.length})`, { parameter });
  if (max !== undefined && value.length > max) throw new HemValidationError(`Invalid ${parameter}: must be at most ${max} bytes (is ${value.length})`, { parameter });
  return value;
}

/**
 * Check a peer and return its body fields: `{ ext_kid }` (lower-case key
 * id) or `{ pubkey }` (base64). Both forms, neither, or a malformed value
 * raise {@link HemValidationError} naming `parameter`.
 */
// implements: REQ-KEY-009, REQ-OPS-010, REQ-OPS-015
export function peerFields(peer: unknown, parameter = 'peer', { maxPubkeyBytes }: { maxPubkeyBytes?: number } = {}): Readonly<Record<string, string>> {
  if (typeof peer !== 'object' || peer === null) throw new HemValidationError(`Invalid ${parameter}: must be an object with extKid or pubkey`, { parameter });
  const { extKid, pubkey } = peer as { extKid?: unknown; pubkey?: unknown };
  const hasKid = extKid !== undefined;
  const hasPubkey = pubkey !== undefined;
  if (hasKid === hasPubkey) throw new HemValidationError(`Invalid ${parameter}: give exactly one of extKid or pubkey`, { parameter });
  if (hasKid) return { ext_kid: validateKid(extKid, `${parameter}.extKid`) };
  const options = maxPubkeyBytes === undefined ? {} : { max: maxPubkeyBytes };
  return { pubkey: bytesToBase64(validatePubkey(pubkey, `${parameter}.pubkey`, options)) };
}

/**
 * The optional-peer form of {@link peerFields}, for `keys.derive`: no peer
 * (`undefined`) gives no field at all — the device then derives from an
 * HMAC parent (OAS 5142-5153) — and a given peer must be exactly one of
 * the two forms, as for {@link peerFields}. `null` or an object with
 * neither member is refused rather than read as "no peer".
 */
// implements: REQ-KEY-009
export function optionalPeerFields(peer: unknown, parameter = 'peer', options: { maxPubkeyBytes?: number } = {}): Readonly<Record<string, string>> {
  if (peer === undefined) return {};
  if (typeof peer === 'object' && peer !== null) {
    const { extKid, pubkey } = peer as { extKid?: unknown; pubkey?: unknown };
    if (extKid === undefined && pubkey === undefined) {
      throw new HemValidationError(`Invalid ${parameter}: give extKid or pubkey, or omit ${parameter} to derive from an HMAC parent`, { parameter });
    }
  }
  return peerFields(peer, parameter, options);
}
