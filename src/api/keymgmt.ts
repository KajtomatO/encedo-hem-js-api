/**
 * Key-management bindings: create and get; list and search; delete (M1);
 * update, import and derive (M2); the listing with public keys, the search
 * filters and the record-returning create and derive (M4).
 *
 * @packageDocumentation
 */
import { bytesToBase64 } from '../codec/base64.js';
import { validateDescription, validateKeyDescription, validateKid, validateLabel, validateOptionalBytes, validateSearchPattern } from '../codec/validate.js';
import { HemBadRequestError, HemDeviceStateError, HemOperationFailedError, HemProtocolError, HemValidationError, copyError } from '../errors.js';
import type { CallOptions } from '../transport/transport.js';
import {
  type BindingContext,
  type OperationSpec,
  type ResponseObject,
  invoke,
  optional,
  readBase64,
  readInteger,
  readString,
} from './core.js';
import {
  DERIVABLE_KEY_TYPES,
  type DerivableKeyType,
  HPKE_KEY_TYPES,
  IMPORTABLE_KEY_TYPES,
  IMPORT_KEY_MODES,
  IMPORT_PUBKEY_BYTES,
  type ImportKeyMode,
  type ImportableKeyType,
  KEY_MODES,
  KEY_TYPES,
  type KeyMode,
  type KeyType,
  type KeyTypeInfo,
  parseKeyType,
} from './key-type.js';
import { type KeyPeer, optionalPeerFields, validatePubkey } from './peer.js';

export const KEY_CREATE: OperationSpec = {
  name: 'keys.create',
  group: 'keymgmt',
  method: 'POST',
  path: '/api/keymgmt/create',
  scope: 'keymgmt:gen',
  tlsOnly: true,
  required: ['kid'],
};

export const KEY_GET: OperationSpec = {
  name: 'keys.get',
  group: 'keymgmt',
  method: 'GET',
  path: '/api/keymgmt/get/{kid}',
  scope: 'keymgmt:use:{kid}',
  tlsOnly: true,
  required: ['updated'],
};

export const KEY_LIST: OperationSpec = {
  name: 'keys.list',
  group: 'keymgmt',
  method: 'GET',
  path: '/api/keymgmt/list',
  scope: 'keymgmt:list',
  tlsOnly: true,
  required: ['offset', 'total', 'listed', 'list'],
};

export const KEY_LIST_OFFSET: OperationSpec = { ...KEY_LIST, path: '/api/keymgmt/list/{offset}' };

export const KEY_LIST_PAGE: OperationSpec = { ...KEY_LIST, path: '/api/keymgmt/list/{offset}/{limit}' };

/** The listing with public keys (OAS 4331-4409): scope `keymgmt:list`, HTTPS only. */
// implements: REQ-KEY-010
export const KEY_LIST_PUBKEY: OperationSpec = { ...KEY_LIST, path: '/api/keymgmt/list/{offset}/{limit}/pubkey' };

export const KEY_SEARCH: OperationSpec = {
  name: 'keys.search',
  group: 'keymgmt',
  method: 'POST',
  path: '/api/keymgmt/search',
  scope: 'keymgmt:search',
  tlsOnly: true,
  required: ['offset', 'total', 'listed', 'list'],
};

export const KEY_DELETE: OperationSpec = {
  name: 'keys.delete',
  group: 'keymgmt',
  method: 'DELETE',
  path: '/api/keymgmt/delete/{kid}',
  scope: 'keymgmt:del',
  tlsOnly: true,
  required: [],
  emptyResponse: true,
};

export const KEY_UPDATE: OperationSpec = {
  name: 'keys.update',
  group: 'keymgmt',
  method: 'POST',
  path: '/api/keymgmt/update',
  scope: 'keymgmt:upd',
  tlsOnly: true,
  required: [],
  emptyResponse: true,
};

export const KEY_IMPORT: OperationSpec = {
  name: 'keys.import',
  group: 'keymgmt',
  method: 'POST',
  path: '/api/keymgmt/import',
  scope: 'keymgmt:imp',
  tlsOnly: true,
  required: ['kid'],
};

export const KEY_DERIVE: OperationSpec = {
  name: 'keys.derive',
  group: 'keymgmt',
  method: 'POST',
  path: '/api/keymgmt/derive',
  scope: 'keymgmt:gen',
  tlsOnly: true,
  required: ['kid'],
};

/** Largest page the device returns (OAS 9023-9036, 11445-11452). */
export const MAX_PAGE_SIZE = 15;

/** Largest offset of a key listing (OAS 9008-9021). */
const MAX_LIST_OFFSET = 999_999_999;

/** Largest offset of a key search (OAS 11437-11444). */
const MAX_SEARCH_OFFSET = 65_535;

/**
 * Largest peer public key of a derive: a compressed P-521 point (OAS
 * 5022-5024, 11603-11611 — the wire limit is 70 bytes, but no valid peer is
 * longer than 67).
 */
const MAX_DERIVE_PEER_PUBKEY_BYTES = 67;

/** Largest HKDF salt of a derive (OAS 11629-11636). */
const MAX_DERIVE_SALT_BYTES = 128;

/** One record of the key repository, as listed or found. */
export interface KeyEntry {
  /** Key id, 32 lower-case hex characters. */
  readonly kid: string;
  /** Key type: attribute flags and algorithm. */
  readonly type: KeyTypeInfo;
  /** Label. */
  readonly label: string;
  /** Creation time, Unix seconds. */
  readonly created: number;
  /** Last attribute update, Unix seconds. */
  readonly updated: number;
  /** Description, when the key has one. */
  readonly descr?: Uint8Array;
  /**
   * Public key, when the device sent one: only in a listing with
   * `withPubkey` under the device policy `pubkey_in_list`, or a search with
   * `returnPubkey` under `pubkey_in_search` (OAS 4337-4347, 4455-4459).
   * Only asymmetric keys and imported public keys with a stored public part
   * get one (format of {@link KeyDetails.pubkey}); `GENERIC_DER` records and
   * symmetric keys never.
   */
  readonly pubkey?: Uint8Array;
}

/**
 * One page of keys: the device's list or search envelope (OAS 11332-11361).
 * Records are in storage (write) order, oldest first; an update moves a
 * record to the end (OAS 11335-11337).
 */
export interface KeyPage {
  /** Offset of the first record of this page (the requested offset). */
  readonly offset: number;
  /**
   * Valid (not deleted) records in the whole key storage, unreadable ones
   * included — for a search too: it is the storage size, not the number of
   * matches (OAS 11355-11357, 4450-4451).
   */
  readonly total: number;
  /**
   * Page slots used. List: the entries in `keys` plus `invalid` — the next
   * page starts at `offset + listed` (OAS 4149-4152, 11358-11361). Search:
   * the entries in `keys`.
   */
  readonly listed: number;
  /** Deleted records (holes) in the whole key storage (OAS 11344-11346). */
  readonly deleted: number;
  /**
   * Records met while filling this page that are not deleted but cannot be
   * read (flash CRC error); 0 when the reply omits it. In a listing they
   * take a page slot and are absent from `keys`; in a search they take no
   * slot and are counted from the start of the storage (OAS 11347-11354).
   */
  readonly invalid: number;
  readonly keys: readonly KeyEntry[];
}

/** Paging of {@link KeysApi.list}. */
export interface ListKeysParams {
  /** Number of valid records to skip, 0 to 999 999 999 (OAS 9008-9021); default 0. */
  offset?: number | undefined;
  /** Page size from 1 to 15; default 15. */
  count?: number | undefined;
  /**
   * Ask for the public keys: `GET /api/keymgmt/list/{offset}/{limit}/pubkey`
   * (offset default 0, limit `count` or 15). Honoured only with the device
   * policy `pubkey_in_list`; without it the device answers as without the
   * option (OAS 4343-4347). With public keys a page ends after 3 ML-KEM /
   * ML-DSA public keys, so `listed` may be smaller than the page size
   * (OAS 4349-4351).
   */
  withPubkey?: boolean | undefined;
}

/** Options of {@link KeysApi.listAll}: the call options plus the public-key request of {@link ListKeysParams.withPubkey}. */
export interface ListAllKeysOptions extends CallOptions {
  /** List with public keys (`/pubkey` pages, policy `pubkey_in_list`); see {@link ListKeysParams.withPubkey}. */
  withPubkey?: boolean | undefined;
}

/** How a search needle is matched against key descriptions. */
export type DescriptionMatch = 'prefix' | 'suffix' | 'contains';

/** Parameters of {@link KeysApi.search}. */
export interface SearchKeysParams {
  /** Bytes to look for, 1 to 128 (OAS 4424, 11426-11435). A pattern starting with `EXTAID` is allowed: that is how pairing records are found. */
  descr: Uint8Array;
  /** Where the bytes must appear in the description; default `contains`. */
  match?: DescriptionMatch | undefined;
  /** Matching keys to skip, 0 to 65 535 (OAS 11437-11444); default 0. */
  offset?: number | undefined;
  /** Page size from 1 to 15; default 15. */
  limit?: number | undefined;
  /**
   * Only keys of this exact type (one of the 24 {@link KEY_TYPES}; the
   * system type `GENERIC_DER` cannot be a filter, OAS 4427-4433, 11460-11466).
   * Sent as `type` when given.
   */
  type?: KeyType | undefined;
  /**
   * Only keys that carry every usage flag of this mode (one of the six
   * {@link KEY_MODES}, sent as `mode` when given; OAS 4427-4431, 11453-11459):
   * `ECDH` also matches `ECDH,ExDSA` and `ECDH_RAW` keys, `ExDSA` every
   * signing key, `ECDH_RAW` and `ECDH_RAW,ExDSA` only keys with the
   * `ECDH_RAW` flag, `HPKE` only HPKE keys. A filter that fits nothing gives
   * an empty page.
   */
  mode?: KeyMode | undefined;
  /**
   * Ask for the public keys of the matches (sent as `return_pubkey: true`).
   * Honoured only with the device policy `pubkey_in_search`; silently
   * ignored otherwise (OAS 4455-4459, 11467-11473).
   */
  returnPubkey?: boolean | undefined;
}

function validateOffset(value: unknown, max: number, parameter = 'offset'): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > max) {
    throw new HemValidationError(`Invalid ${parameter}: must be a whole number from 0 to ${max}`, { parameter });
  }
  return value;
}

function validatePageSize(value: unknown, parameter: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > MAX_PAGE_SIZE) {
    throw new HemValidationError(`Invalid ${parameter}: must be a whole number from 1 to ${MAX_PAGE_SIZE}`, { parameter });
  }
  return value;
}

function validateFlag(value: unknown, parameter: string): boolean {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') throw new HemValidationError(`Invalid ${parameter}: must be a boolean`, { parameter });
  return value;
}

function validateMode<M extends string>(mode: unknown, modes: readonly M[]): M {
  if (!(modes as readonly string[]).includes(mode as string)) {
    throw new HemValidationError(`Invalid mode: must be exactly one of ${modes.join(', ')}`, { parameter: 'mode' });
  }
  return mode as M;
}

/**
 * The `mode` to send with a key type: the caller's, validated against the
 * operation's literals and sent for any type it is given for; else `ECDH`
 * for a `SECP*` type, because the device gives such a key no usage flag at
 * all without one (OAS 4742-4746, 5033-5034; ARCHITECTURE.md §6 quirk 11,
 * user decision 2026-10-27); else none. `HPKE` is refused for a type
 * outside {@link HPKE_KEY_TYPES} (the device's 400, OAS 4759, 4846-4847).
 */
// implements: REQ-KEY-001, REQ-KEY-008, REQ-KEY-009
function keyMode<M extends string>(type: string, mode: unknown, modes: readonly M[]): M | 'ECDH' | undefined {
  if (mode !== undefined) {
    const checked = validateMode(mode, modes);
    if (checked === 'HPKE' && !(HPKE_KEY_TYPES as readonly string[]).includes(type)) {
      throw new HemValidationError(`Invalid mode: HPKE is accepted only for ${HPKE_KEY_TYPES.join(', ')}`, { parameter: 'mode' });
    }
    return checked;
  }
  return type.startsWith('SECP') ? 'ECDH' : undefined;
}

/**
 * Run a key call and give a 406 its 1.3.1 meaning for that call: a storage
 * error, never "not found" (OAS 348; a missing key is 404).
 */
async function storage406<T>(run: () => Promise<T>, meaning: string): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof HemOperationFailedError && error.status === 406) throw copyError(error, {}, `${error.message}: ${meaning}`);
    throw error;
  }
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

/** Map a list or search envelope (OAS 11332-11361); `invalid` and `deleted` default to 0 when absent (REQ-API-006). */
// implements: REQ-KEY-004
function readPage(spec: OperationSpec, r: ResponseObject): KeyPage {
  const list = r['list'];
  if (!Array.isArray(list)) throw new HemProtocolError(`${spec.name}: response field "list" is not an array`, { operation: spec.name });
  const keys = list.map((item: unknown, index): KeyEntry => {
    if (typeof item !== 'object' || item === null) {
      throw new HemProtocolError(`${spec.name}: list entry ${index} is not an object`, { operation: spec.name });
    }
    const entry = item as ResponseObject;
    for (const field of ['kid', 'created', 'type', 'label', 'updated']) {
      if (entry[field] === undefined || entry[field] === null) {
        throw new HemProtocolError(`${spec.name}: response field "list[${index}].${field}" is missing`, { operation: spec.name });
      }
    }
    const descr = optional(readBase64, spec, entry, 'descr');
    // implements: REQ-KEY-010, REQ-KEY-012 — `pubkey` only with /pubkey or return_pubkey and the matching policy (OAS 4337-4347, 4455-4459).
    const pubkey = optional(readBase64, spec, entry, 'pubkey');
    return {
      kid: readKid(spec, entry),
      type: parseKeyType(readString(spec, entry, 'type')),
      label: readString(spec, entry, 'label'),
      created: readInteger(spec, entry, 'created'),
      updated: readInteger(spec, entry, 'updated'),
      ...(descr === undefined ? {} : { descr }),
      ...(pubkey === undefined ? {} : { pubkey }),
    };
  });
  return {
    offset: readInteger(spec, r, 'offset'),
    total: readInteger(spec, r, 'total'),
    listed: readInteger(spec, r, 'listed'),
    deleted: optional(readInteger, spec, r, 'deleted') ?? 0,
    invalid: optional(readInteger, spec, r, 'invalid') ?? 0,
    keys,
  };
}

/** Parameters of {@link KeysApi.create}. */
export interface CreateKeyParams {
  /** 1 to 64 printable ASCII characters. */
  label: string;
  /** Key type; `SHA2-*` / `SHA3-*` types are HMAC keys, `SHA1` an OTP seed. */
  type: KeyType;
  /**
   * Usage flags, sent for any type when given (the device ignores it where
   * it does not matter, OAS 4742-4758): `ECDH`, `ExDSA`, `ECDH,ExDSA`,
   * `ECDH_RAW`, `ECDH_RAW,ExDSA` or `HPKE` (`HPKE` only for
   * {@link HPKE_KEY_TYPES}). For a `SECP*` type `ECDH` is sent when omitted.
   */
  mode?: KeyMode | undefined;
  /** Binary description, 1 to 128 bytes, not starting with `EXTAID`; searchable with `keys.search`. Omit for none; an empty value is refused. */
  descr?: Uint8Array | undefined;
}

/**
 * Parameters of {@link KeysApi.update}: the key id and at least one of
 * `label` and `descr`. Each field is updated on its own (OAS 478-483,
 * 11509-11538): a field left out keeps its stored value.
 */
export interface UpdateKeyParams {
  /** Key id, 32 hexadecimal characters. */
  kid: string;
  /** New label, 1 to 64 printable ASCII characters. Omit to keep the stored label (a label cannot be removed). */
  label?: string | undefined;
  /**
   * New description, at most 128 bytes, not starting with `EXTAID`; it
   * replaces the stored one as a whole. Omit to keep the stored
   * description; an empty array removes it (sent as `descr: ""`).
   */
  descr?: Uint8Array | undefined;
}

/** Parameters of {@link KeysApi.import}. */
export interface ImportKeyParams {
  /** 1 to 64 printable ASCII characters. */
  label: string;
  /**
   * The public key, of exactly the length of its type ({@link IMPORT_PUBKEY_BYTES},
   * OAS 5021-5031): a compressed SEC1 point for `SECP*` types, the raw key
   * for the others.
   */
  pubkey: Uint8Array;
  /** Key type of the public key; asymmetric types only. */
  type: ImportableKeyType;
  /**
   * Usage flags: `ECDH`, `ExDSA` or `ECDH,ExDSA` (OAS 11560-11567), sent for
   * any type when given; they matter for `SECP*` and for `ED25519`, which
   * gains `ECDH` (OAS 5033-5036). For a `SECP*` type `ECDH` is sent when
   * omitted.
   */
  mode?: ImportKeyMode | undefined;
  /** Binary description, 1 to 128 bytes, not starting with `EXTAID`. Omit for none; an empty value is refused. */
  descr?: Uint8Array | undefined;
}

/** Parameters of {@link KeysApi.derive}. */
export interface DeriveKeyParams {
  /**
   * The parent key (OAS 11580-11587). With a `peer`: a stored private key
   * with the `ECDH` flag (`SECP*`, `CURVE25519`, `CURVE448`, or `ED25519`
   * with `ECDH`; an `HPKE`-only key has no `ECDH` flag). Without a peer: an
   * HMAC `SHA2-256`, `SHA2-384` or `SHA2-512` key. No `keymgmt:use:<kid>`
   * token is needed for it (OAS 5174-5176).
   */
  kid: string;
  /** Label of the new key, 1 to 64 printable ASCII characters. */
  label: string;
  /** Type of the new key: one of the 18 {@link DERIVABLE_KEY_TYPES} (any creatable type except the post-quantum ones). */
  type: DerivableKeyType;
  /**
   * The peer public key, a stored key id or raw bytes (1 to 67 bytes: a
   * compressed point for a `SECP*` parent, 32 bytes for an X25519 or
   * Ed25519 parent, 56 for X448). With a peer the input keying material is
   * the ECDH secret of `kid` and the peer; leave it out to derive from the
   * secret of an HMAC `SHA2-*` parent (OAS 5142-5153).
   */
  peer?: KeyPeer | undefined;
  /**
   * Usage flags of the new key, sent for any target type when given (one of
   * the six {@link KEY_MODES}; `HPKE` only for the NIST curves, `CURVE25519`
   * and `CURVE448`, OAS 11612-11621). For a `SECP*` target `ECDH` is sent
   * when omitted.
   */
  mode?: KeyMode | undefined;
  /** Binary description of the new key, 1 to 128 bytes, not starting with `EXTAID`. Omit for none; an empty value is refused. */
  descr?: Uint8Array | undefined;
  /**
   * HKDF salt, 1 to 128 bytes, sent as `hkdf_salt` (OAS 11629-11636). Omit
   * for none (HKDF without salt); an empty value is refused. Different salts
   * derive different keys from the same parent.
   */
  hkdfSalt?: Uint8Array | undefined;
}

/** Parameters of {@link KeysApi.createWithRecord}: those of {@link KeysApi.create} plus the public-key request. */
export interface CreateKeyWithRecordParams extends CreateKeyParams {
  /** Ask for the public key of an asymmetric key in the record (sent as `return_pubkey: true`, OAS 11504-11507); no device policy is needed. */
  returnPubkey?: boolean | undefined;
}

/** Parameters of {@link KeysApi.deriveWithRecord}: those of {@link KeysApi.derive} plus the public-key request. */
export interface DeriveKeyWithRecordParams extends DeriveKeyParams {
  /** Ask for the public key of an asymmetric target in the record (sent as `return_pubkey: true`, OAS 11637-11640); no device policy is needed. */
  returnPubkey?: boolean | undefined;
}

/**
 * The result of {@link KeysApi.createWithRecord} and
 * {@link KeysApi.deriveWithRecord}: the new key id and the stored record the
 * device read back (OAS 11388-11395).
 */
export interface CreatedKey {
  /** Key id of the new key, 32 lower-case hex characters. */
  readonly kid: string;
  /**
   * The stored record, parsed as {@link KeysApi.get} parses it (`pubkey` only
   * when asked for and the key is asymmetric). Absent when the device's
   * read-back from flash failed and it answered with the key id only: the
   * key is stored all the same (OAS 4823-4826, 5225-5229).
   */
  readonly record?: KeyDetails;
}

/**
 * A key record as returned by {@link KeysApi.get} (OAS 4546-4566,
 * 11218-11308). Only `updated` is required; the other fields are read when
 * the device sends them.
 */
export interface KeyDetails {
  /** Last attribute update, Unix seconds. */
  readonly updated: number;
  /** Creation time, Unix seconds from the device clock (counts from 0 until the clock is set). */
  readonly created?: number;
  /** Key type, in the same flag form as the listing. */
  readonly type?: KeyTypeInfo;
  /** Label. */
  readonly label?: string;
  /** Description, when the key has one. */
  readonly descr?: Uint8Array;
  /**
   * Public key of an asymmetric key or imported public key (compressed SEC1
   * point for `SECP*`, raw for the others, OAS 11296-11308); for a
   * `PKEY,GENERIC_DER` record (TLS private key, EPA attestation key) the
   * compressed SEC1 point of its EC key. Absent for symmetric keys.
   */
  readonly pubkey?: Uint8Array;
  /** The certificate DER of a `CERT,GENERIC_DER` record; no other record has one. */
  readonly der?: Uint8Array;
}

/** Read a key id from a response: 32 hexadecimal characters, returned in lower case. */
export function readKid(spec: OperationSpec, object: ResponseObject, field = 'kid'): string {
  const kid = readString(spec, object, field);
  if (!/^[0-9a-fA-F]{32}$/.test(kid)) throw new HemProtocolError(`${spec.name}: response field "${field}" is not a 32-hex-character key id`, { operation: spec.name });
  return kid.toLowerCase();
}

/** Fields of a stored record (`KeyObject`, OAS 11218-11308) besides `kid`. */
const RECORD_FIELDS = ['created', 'type', 'label', 'descr', 'updated', 'pubkey', 'der'] as const;

/** Map a stored record as get returns it (OAS 4546-4566): `updated` required, the other fields when sent. */
// implements: REQ-KEY-002, REQ-KEY-013
function readDetails(spec: OperationSpec, r: ResponseObject): KeyDetails {
  const details: { -readonly [K in keyof KeyDetails]: KeyDetails[K] } = { updated: readInteger(spec, r, 'updated') };
  const created = optional(readInteger, spec, r, 'created');
  if (created !== undefined) details.created = created;
  const type = optional(readString, spec, r, 'type');
  if (type !== undefined) details.type = parseKeyType(type);
  const label = optional(readString, spec, r, 'label');
  if (label !== undefined) details.label = label;
  const descr = optional(readBase64, spec, r, 'descr');
  if (descr !== undefined) details.descr = descr;
  const pubkey = optional(readBase64, spec, r, 'pubkey');
  if (pubkey !== undefined) details.pubkey = pubkey;
  const der = optional(readBase64, spec, r, 'der');
  if (der !== undefined) details.der = der;
  return details;
}

/**
 * The result of a create or derive reply (`KeymgmtCreateReply`, OAS
 * 11388-11395): the key id, and the record when the reply carries any record
 * field — a `kid`-only reply (failed read-back, OAS 4823-4826) has none.
 * A record that cannot be parsed raises `HemProtocolError` naming the stored
 * key id.
 */
// implements: REQ-KEY-013
function readCreated(spec: OperationSpec, r: ResponseObject, kid: string): CreatedKey {
  if (!RECORD_FIELDS.some((field) => r[field] !== undefined && r[field] !== null)) return { kid };
  try {
    return { kid, record: readDetails(spec, r) };
  } catch (error) {
    if (error instanceof HemProtocolError) throw copyError(error, {}, `${error.message} (the key ${kid} is stored)`);
    throw error;
  }
}

/** `client.keys`: the device's key repository. Every call needs an `https:` device URL. */
export interface KeysApi {
  /**
   * Generate a key on the device and return its key id (32 lower-case hex
   * characters). The key material never leaves the device.
   *
   * The flags a key gets (OAS 4742-4761): `SECP*` — `ATT,PKEY` plus exactly
   * the `mode` flags (`ECDH_RAW` gives `ECDH,ECDH_RAW`; `HPKE` alone, not for
   * `SECP256K1`); `CURVE25519` / `CURVE448` — `ECDH`, `ECDH,ECDH_RAW` with an
   * `ECDH_RAW*` mode, or `HPKE` alone with `HPKE`; `ED25519` — `ExDSA`, plus
   * `ECDH` when the mode contains it and `ECDH_RAW` with an `ECDH_RAW*`
   * mode; `ED448` — `ExDSA`; `MLKEM*` — `PQC`, plus `HPKE` with `HPKE`;
   * `MLDSA*` — `PQC`; the symmetric types (`SHA2-*`, `SHA3-*`, `SHA1`,
   * `AES*`) — `ATT` only. A key with `ECDH_RAW` returns its raw ECDH secret
   * without the `raw_ecdh_enabled` policy. `HPKE` with another type is
   * refused before sending. The mode literals are exact (`ExDSA,ECDH` is
   * refused).
   *
   * A `SECP*` key is created with mode `ECDH` unless `mode` is given: the
   * device grants a `SECP*` key created without a mode no usage flag at all
   * (it can neither sign nor run ECDH). The library supplies this default;
   * a `SECP*` key signs only when its mode includes `ExDSA`. `SHA1` is a
   * 20-byte HOTP / TOTP seed that only the OTP operation uses
   * (OAS 4757-4759). Generating a post-quantum key (`MLKEM*`, `MLDSA*`) can
   * take longer than the default 30 s limit; pass a larger `timeoutMs` for
   * it.
   *
   * A full user part of the key storage (the last 8128 bytes are kept for
   * system records) raises `HemDeviceStateError` (409, OAS 4784-4785); a
   * failed generation or flash write raises `HemOperationFailedError` (406).
   *
   * Device call: `POST /api/keymgmt/create`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:gen`. Introduced in M1.
   */
  create(params: CreateKeyParams, options?: CallOptions): Promise<string>;

  /**
   * Generate a key as {@link KeysApi.create} does — the same parameters,
   * validation, flags and errors — and return its key id together with the
   * stored record the device reads back from flash: `created`, `type`,
   * `label`, `descr`, `updated`, in the form of {@link KeysApi.get}
   * (OAS 4823-4838, 11388-11395). With `returnPubkey` the request carries
   * `return_pubkey: true` and the record of an asymmetric key holds its
   * public key, so no get is needed for it; no device policy is involved
   * (OAS 11504-11507). When the read-back fails the device answers with the
   * key id only: the key is stored and the result has no `record`.
   *
   * Device call: `POST /api/keymgmt/create`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:gen`. Introduced in M4.
   */
  createWithRecord(params: CreateKeyWithRecordParams, options?: CallOptions): Promise<CreatedKey>;

  /**
   * Read one key record: its creation and update times, type (the flag form
   * of the listing), label, description and public part. Private material
   * is never returned. The public part per record kind (OAS 4552-4561):
   * an asymmetric key or imported public key — `pubkey` (a compressed SEC1
   * point for `SECP*`: 33 / 49 / 67 / 33 bytes; raw for the others: X25519
   * 32, X448 56, Ed25519 32, Ed448 57, ML-KEM 800 / 1184 / 1568, ML-DSA
   * 1312 / 1952 / 2592 bytes, OAS 11296-11308); a `PKEY,GENERIC_DER` record
   * (TLS private key, EPA attestation key) — only `pubkey`, the compressed
   * point of its EC key, never the DER; a `CERT,GENERIC_DER` record — `der`,
   * the certificate; a symmetric key (HMAC, `SHA1`, AES) — none.
   *
   * An unknown key id raises `HemNotFoundError` (404, OAS 4627-4630). A 406
   * raises `HemOperationFailedError` and means a storage read error — the
   * record fails its CRC, its material does not import, or the repository
   * is not ready; when the key storage is full to its last chunk or the
   * walk meets a corrupted record length, also for a key id that does not
   * exist (OAS 4631-4637).
   *
   * Device call: `GET /api/keymgmt/get/{kid}`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:use:<kid>` (the key id in lower case in
   * the path and in the scope, which the device compares as text,
   * OAS 4563-4566; the same token serves crypto operations on that key).
   * Introduced in M1.
   */
  get(kid: string, options?: CallOptions): Promise<KeyDetails>;

  /**
   * Delete one key record — of any type, with no read-only protection
   * (OAS 4656-4661): user keys and imported keys, but also the device's TLS
   * private key and certificate (`GENERIC_DER`; the device then has no TLS
   * material), on EPA the attestation key (attestation then answers 409),
   * and the `EXTAID` record of a paired authenticator app (this is how a
   * pairing is removed). Check the record before deleting it. Every copy
   * with the key id is wiped; the space is reused only after the key-storage
   * reclaim (`defrag/start`, OAS 4663-4668). The cached `keymgmt:use:<kid>`
   * token of the deleted key is discarded.
   *
   * An unknown key id — also a second delete of the same key — raises
   * `HemNotFoundError` (404, OAS 4707-4709). A 406 raises
   * `HemOperationFailedError` and means a storage error (a flash wipe or a
   * CRC failed, out of memory; for a key id that does not exist when the
   * storage is full to its last chunk); it is also the answer when the
   * record is wiped but the cleanup of a second copy failed, and a repeated
   * delete then answers 404 (OAS 4710-4718).
   *
   * Device call: `DELETE /api/keymgmt/delete/{kid}`. HTTPS only (the device
   * answers plain HTTP with 418; the client refuses before sending).
   *
   * @remarks Token scope: `keymgmt:del`. Introduced in M1.
   */
  delete(kid: string, options?: CallOptions): Promise<void>;

  /**
   * Change a key's label, its description, or both, each field on its own
   * (OAS 478-483, 4889-4894): a field left out keeps its stored value, a
   * given `label` replaces the label, a given `descr` replaces the
   * description as a whole, and an empty `descr` removes it (the request
   * carries `descr: ""`). A call with neither `label` nor `descr` raises
   * `HemValidationError` (parameter `params`) before any request; so does a
   * description starting with the reserved `EXTAID` (OAS 4915). The key
   * type, its material and `created` stay; `updated` becomes the device
   * time.
   *
   * The device rewrites the record: the new copy is appended and the old
   * one wiped, so on firmware 1.3.1 the key moves to the end of
   * {@link KeysApi.list} (OAS 4898-4899) — do not rely on the list order.
   *
   * An unknown key id raises `HemNotFoundError` (404, OAS 4977-4979). A 409
   * raises `HemDeviceStateError`: the record is a read-only system record
   * (`GENERIC_DER`: the TLS key or certificate, the attestation key or
   * certificate; they can only be deleted, OAS 4906-4909), the record is a
   * paired authenticator (`EXTAID` description) and the request carries
   * `descr` — such a record takes a new label only, and unpairing is
   * {@link KeysApi.delete} (OAS 4911-4915) — the key repository is not
   * ready, the user part of the key storage has no room for the rewritten
   * record, FLS is active, or the device is busy or not initialised
   * (OAS 4920, 4989-4995). A 406 raises `HemOperationFailedError`
   * and means a storage error: the old attributes are kept, except when the
   * cleanup of a leftover copy failed after the new attributes were
   * already stored (OAS 4900-4904, 4981-4988). When the record cannot be
   * read nothing is written (OAS 4895-4896).
   *
   * Device call: `POST /api/keymgmt/update`. HTTPS only.
   *
   * Field by field since 1.0.0 (firmware 1.3.1); 0.2.1 required both
   * fields and left `descr` out to clear it, which firmware 1.3.1 takes as
   * "keep".
   *
   * @remarks Token scope: `keymgmt:upd`. Introduced in M2.
   */
  update(params: UpdateKeyParams, options?: CallOptions): Promise<void>;

  /**
   * Store an external public key and return its key id (32 lower-case hex
   * characters). Asymmetric types only. The key must have the exact length
   * of its type, checked before sending (OAS 5021-5031): `SECP256R1` 33,
   * `SECP384R1` 49, `SECP521R1` 67, `SECP256K1` 33 (compressed SEC1
   * points), `CURVE25519` 32, `CURVE448` 56, `ED25519` 32, `ED448` 57,
   * `MLKEM512` 800, `MLKEM768` 1184, `MLKEM1024` 1568, `MLDSA44` 1312,
   * `MLDSA65` 1952, `MLDSA87` 2592 bytes. The device also checks the point:
   * an uncompressed or invalid `SECP*` point, or an X25519 key of u = 0, 1,
   * at least p − 1 or with bit 255 set, is refused with `HemBadRequestError`
   * (400, OAS 5088-5099).
   *
   * The modes are `ECDH`, `ExDSA` and `ECDH,ExDSA` (`HPKE` and `ECDH_RAW*`
   * are refused before sending). A `SECP*` key gets exactly the mode flags,
   * an `ED25519` key gains `ECDH` with a mode that contains it, the other
   * types ignore the mode (OAS 5033-5036); imported keys carry neither
   * `PKEY` nor `ATT`. A `SECP*` key is imported with mode `ECDH` unless
   * `mode` is given; without a mode the device stores a key that cannot
   * serve as an ECDH peer.
   *
   * The key id is derived from the key as sent, so importing the same key
   * again raises `HemDeviceStateError` (409, OAS 5114-5118) — the code that
   * also covers a full user part of the key storage and a busy device. A
   * 406 (`HemOperationFailedError`) is a flash write or repository read
   * failure.
   *
   * Device call: `POST /api/keymgmt/import`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:imp`. Introduced in M2.
   */
  import(params: ImportKeyParams, options?: CallOptions): Promise<string>;

  /**
   * Derive a new key on the device from a stored parent key, store it and
   * return its key id. The derivation is documented (OAS 5142-5162), so a
   * party holding the same inputs reproduces the key outside the device:
   *
   * - **Input keying material (IKM).** With a `peer`: the full ECDH secret
   *   Z of `kid` and the peer (the SP 800-56A x-coordinate, or the RFC 7748
   *   X25519 / X448 output); `kid` is a private key with `ECDH` and the peer
   *   of the same curve with `ECDH` (X25519 and Ed25519+`ECDH` mix). Without
   *   a peer: the secret of an HMAC `SHA2-256` / `SHA2-384` / `SHA2-512`
   *   parent — one stored secret, diversified by `hkdfSalt`, gives a key
   *   hierarchy.
   * - **KDF.** HKDF-SHA512 (RFC 5869) with salt = `hkdfSalt` (none when
   *   omitted) and info = `encedo-derive:v1:<target type in lower case>`
   *   (for example `encedo-derive:v1:sha2-256`). The output is the key as
   *   is — X25519 32 bytes, X448 56, Ed25519 32, Ed448 57, HMAC the digest
   *   size, `SHA1` 20, AES 16 / 24 / 32 — except for `SECP*` targets, where
   *   L + 8 bytes are reduced to a scalar in [1, n-1] (FIPS 186-5 A.2.1).
   *   The key id is, as for every key, the first 16 bytes of SHA-1 of the
   *   public key or of the secret (OAS 4738-4740).
   * - **Targets.** The 18 {@link DERIVABLE_KEY_TYPES}, `SHA1` and `SECP*`
   *   included; a `SECP*` target gets only its `mode` flags (none without),
   *   so `mode: ECDH` is sent for it unless `mode` is given. A derived key
   *   never carries `ATT` (OAS 5138, 5164-5167).
   *
   * Keys derived by firmware 1.2.x are not reproduced by 1.3.x (another
   * IKM length and HKDF-SHA256). Deriving the same key twice gives the same
   * key id and raises `HemDeviceStateError` (409), which also covers a full
   * user part of the key storage and a busy, uninitialised or failed (FLS)
   * device (OAS 5273-5277). `HemOperationFailedError` (406) means the
   * parent or the peer is unknown or unsuitable — not found, without
   * `ECDH`, an `HPKE`-only key, another curve, a peer of the wrong length
   * or not a valid point, or (without a peer) not an HMAC `SHA2-*` key —
   * or an HKDF or storage failure (OAS 5264-5272). Both peer forms, an
   * unknown or post-quantum target and `HPKE` with another target are
   * refused before sending. A reply carrying the parent's own key id
   * (firmware 1.2.2's answer to an unsupported target) raises
   * `HemProtocolError`.
   *
   * Device call: `POST /api/keymgmt/derive`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:gen` (the device also accepts
   * `keymgmt:derive`, OAS 5174-5176). Introduced in M2. Redesigned for
   * firmware 1.3.1 in M4.
   */
  derive(params: DeriveKeyParams, options?: CallOptions): Promise<string>;

  /**
   * Derive a key as {@link KeysApi.derive} does — the same parameters,
   * validation, derivation and errors — and return its key id together with
   * the stored record the device reads back: `created`, `type`, `label`,
   * `descr`, `updated`, in the form of {@link KeysApi.get}
   * (OAS 5225-5239, 11388-11395). With `returnPubkey` the request carries
   * `return_pubkey: true` and the record of an asymmetric target holds its
   * public key; a symmetric target never has one (OAS 11637-11640). When
   * the read-back fails the device answers with the key id only: the key is
   * stored and the result has no `record`.
   *
   * Device call: `POST /api/keymgmt/derive`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:gen` (the device also accepts
   * `keymgmt:derive`, OAS 5174-5176). Introduced in M4.
   */
  deriveWithRecord(params: DeriveKeyWithRecordParams, options?: CallOptions): Promise<CreatedKey>;

  /**
   * One page of the key storage, at most 15 records, in storage (write)
   * order, oldest first; an update moves a record to the end. Besides the
   * caller's keys and imported keys the listing holds the device's TLS key
   * and certificate (`GENERIC_DER`), on EPA the attestation records, and the
   * `EXTAID` records of paired authenticator apps (OAS 4127-4132). The page
   * carries four counters (see {@link KeyPage}): `total` valid records,
   * `listed` page slots used, `deleted` holes, `invalid` unreadable records
   * — an unreadable record takes a slot but is absent from `keys`, so the
   * next page starts at `offset + listed` (OAS 4149-4152). A repository
   * failure raises `HemDeviceError` (500); a busy or uninitialised device
   * `HemDeviceStateError` (409).
   *
   * With `withPubkey` the call asks for the public keys
   * (`/list/{offset}/{limit}/pubkey`, OAS 4331-4351): every asymmetric key
   * or imported public key with a stored public part also carries `pubkey`
   * (generated pairs and imported keys of the ECC, X25519 / X448, Ed25519 /
   * Ed448, ML-KEM and ML-DSA types); `GENERIC_DER` records never do (read
   * them with {@link KeysApi.get}) and symmetric keys have none. The device
   * honours the option only with its policy `pubkey_in_list`, set once at
   * provisioning; without it the reply is the plain listing, a normal page
   * without public keys. The library does not probe the policy: read
   * `system.config().policy` to know it. With public keys a page ends after
   * 3 ML-KEM / ML-DSA public keys, so `listed` can be smaller than the page
   * size; continue from `offset + listed` ({@link KeysApi.listAll} does).
   *
   * Device calls: `GET /api/keymgmt/list`, `/list/{offset}`,
   * `/list/{offset}/{limit}` or `/list/{offset}/{limit}/pubkey`, chosen from
   * the parameters. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:list`. Introduced in M1. The public-key
   * listing was added in M4.
   */
  list(params?: ListKeysParams, options?: CallOptions): Promise<KeyPage>;

  /**
   * Every readable record of the key storage, page by page. Each page
   * starts at the previous `offset + listed`; the walk stops when a page
   * uses no slot (`listed` 0) or `offset + listed` reaches `total` — never
   * merely because a page is short, and an unreadable record neither ends
   * the walk nor makes a record appear twice (OAS 4149-4152). With
   * `withPubkey` every page is a public-key listing (see
   * {@link KeysApi.list}); a page cut short after 3 ML-KEM / ML-DSA public
   * keys neither ends the walk nor repeats a record (OAS 4349-4351).
   *
   * @remarks Token scope: `keymgmt:list`. Introduced in M1. `withPubkey` was
   * added in M4.
   */
  listAll(options?: ListAllKeysOptions): Promise<KeyEntry[]>;

  /**
   * Find keys by their description. The pattern (1 to 128 bytes) is sent as
   * strict base64 with a leading `^` (prefix) or a trailing `$` (suffix), or
   * neither (anywhere); the device compares the decoded bytes, and a record
   * without a description or with a shorter one never matches
   * (OAS 4420-4425). A pattern starting with `EXTAID` finds the pairing
   * records. For an exact match use {@link KeysApi.findByDescription}.
   *
   * `offset` skips matching records; `total` is the number of valid records
   * in the whole storage, not the number of matches (OAS 4450-4451). No
   * match is an empty page (200). A 404 is not "no match": it means a route
   * mismatch and raises `HemNotFoundError` (OAS 4529-4530). The device's
   * anonymous prefix search (no token) is not used: the library always
   * authenticates.
   *
   * Filters (firmware 1.3.1, OAS 4427-4433): `type` keeps only keys of that
   * exact type; `mode` keeps the keys that carry every flag it lists —
   * `ECDH` also matches `ECDH,ExDSA` and `ECDH_RAW` keys, while `ECDH_RAW`
   * and `ECDH_RAW,ExDSA` match only keys with the `ECDH_RAW` flag. Both can
   * be combined; a filter that fits nothing gives an empty page. A `type`
   * outside the 24 {@link KEY_TYPES} (`GENERIC_DER` included) or a `mode`
   * outside the six {@link KEY_MODES} raises `HemValidationError` before
   * sending.
   *
   * With `returnPubkey` (sent as `return_pubkey: true`) each asymmetric
   * match with a stored public part carries `pubkey`, but only when the
   * device policy `pubkey_in_search` is on; otherwise the option is
   * silently ignored and the page has no public keys. `GENERIC_DER` records
   * never get one. With public keys a page ends after 3 ML-KEM / ML-DSA
   * keys, so `listed` can be smaller than the limit; continue from
   * `offset + listed` (OAS 4453-4460). The library does not probe the
   * policy: read `system.config().policy` to know it.
   *
   * Device call: `POST /api/keymgmt/search`. HTTPS only.
   *
   * @remarks Token scope: `keymgmt:search`. Introduced in M1. The filters
   * and `returnPubkey` were added in M4.
   */
  search(params: SearchKeysParams, options?: CallOptions): Promise<KeyPage>;

  /**
   * The keys whose description equals `descr` exactly (1 to 128 bytes): a
   * prefix search over all result pages, filtered byte for byte. Each page
   * starts at the previous `offset + listed`; the walk stops on a page with
   * no entries or when the offset reaches `total`, never merely because a
   * page is short.
   *
   * @remarks Token scope: `keymgmt:search`. Introduced in M1.
   */
  findByDescription(descr: Uint8Array, options?: CallOptions): Promise<KeyEntry[]>;
}

/** @internal Implementation of {@link KeysApi}. */
export class KeysApiImpl implements KeysApi {
  readonly #context: BindingContext;

  /** @internal */
  constructor(context: BindingContext) {
    this.#context = context;
  }

  // implements: REQ-KEY-001
  async create(params: CreateKeyParams, options?: CallOptions): Promise<string> {
    return readKid(KEY_CREATE, await this.#create(params, false, options));
  }

  // implements: REQ-KEY-013
  async createWithRecord(params: CreateKeyWithRecordParams, options?: CallOptions): Promise<CreatedKey> {
    const r = await this.#create(params, validateFlag(params?.returnPubkey, 'returnPubkey'), options);
    return readCreated(KEY_CREATE, r, readKid(KEY_CREATE, r));
  }

  // implements: REQ-KEY-001, REQ-KEY-013
  async #create(params: CreateKeyParams, returnPubkey: boolean, options: CallOptions | undefined): Promise<ResponseObject> {
    const label = validateLabel(params?.label);
    if (!(KEY_TYPES as readonly string[]).includes(params.type)) {
      throw new HemValidationError(`Invalid type: must be one of ${KEY_TYPES.join(', ')}`, { parameter: 'type' });
    }
    const body: Record<string, unknown> = { label, type: params.type };
    const mode = keyMode(params.type, params.mode, KEY_MODES);
    if (mode !== undefined) body['mode'] = mode;
    const descr = validateKeyDescription(params.descr);
    if (descr !== undefined) body['descr'] = bytesToBase64(descr);
    // OAS 11504-11507: `true` adds pubkey to the reply; sent only when asked for.
    if (returnPubkey) body['return_pubkey'] = true;
    return invoke(this.#context, KEY_CREATE, { body }, options);
  }

  // implements: REQ-KEY-002
  async get(kid: string, options?: CallOptions): Promise<KeyDetails> {
    const spec = KEY_GET;
    const id = validateKid(kid);
    // OAS 4631-4637: 406 is a storage read error (also for a missing key id when the storage is full or a record length is corrupted).
    const r = await storage406(
      () => invoke(this.#context, spec, { params: { kid: id } }, options),
      'a storage read error (the record fails its CRC or its key material does not import, the repository is not ready, or the walk could not reach the key id)',
    );
    return readDetails(spec, r);
  }

  // implements: REQ-KEY-007
  async delete(kid: string, options?: CallOptions): Promise<void> {
    const id = validateKid(kid);
    // OAS 4710-4718: 406 is a storage error; the record may be wiped already (a repeated delete then answers 404).
    await storage406(
      () => invoke(this.#context, KEY_DELETE, { params: { kid: id } }, options),
      'a storage error (out of memory, a failed flash wipe or CRC, or a corrupted record length); the record may already be wiped, in which case a repeated delete answers 404',
    );
    // The key is gone, so a token scoped to it is useless.
    this.#context.tokens.forget(`keymgmt:use:${id}`);
  }

  // implements: REQ-KEY-006, REQ-KEY-014
  async update(params: UpdateKeyParams, options?: CallOptions): Promise<void> {
    const kid = validateKid(params?.kid);
    const body: Record<string, unknown> = { kid };
    // Each field on its own (OAS 478-483, 11509-11538): an absent field keeps its stored value.
    // The checks follow the device's order: kid, label when present, neither field, descr (OAS 4920-4924).
    if (params.label !== undefined) body['label'] = validateLabel(params.label);
    if (params.label === undefined && params.descr === undefined) {
      throw new HemValidationError('Invalid params: give label, descr or both (an absent field keeps its stored value)', { parameter: 'params' });
    }
    if (params.descr !== undefined) {
      // An empty description is sent as "" and removes the stored one (OAS 11532-11538); EXTAID is refused (OAS 4915).
      body['descr'] = bytesToBase64(validateDescription(params.descr));
    }
    try {
      await storage406(
        () => invoke(this.#context, KEY_UPDATE, { body }, options),
        'a storage error (out of memory, a failed flash write or wipe, or an unreadable record: the old attributes are kept); also when the new attributes are stored but the cleanup of a leftover copy failed',
      );
    } catch (error) {
      // OAS 4906-4915, 4989-4995. Only the 409: a 503 remote lock (OAS 9118-9119) is a HemDeviceStateError too and keeps its own message.
      if (error instanceof HemDeviceStateError && error.status === 409) {
        throw copyError(
          error,
          {},
          `${error.message}: the record is a read-only system record (GENERIC_DER), a paired authenticator record was sent a descr (unpair with keys.delete), the key repository is not ready, the user part of the key storage has no room for the rewritten record, FLS is active, or the device is busy or not initialised`,
        );
      }
      throw error;
    }
  }

  // implements: REQ-KEY-008
  async import(params: ImportKeyParams, options?: CallOptions): Promise<string> {
    const label = validateLabel(params?.label);
    if (!(IMPORTABLE_KEY_TYPES as readonly string[]).includes(params.type)) {
      throw new HemValidationError(`Invalid type: must be an asymmetric type, one of ${IMPORTABLE_KEY_TYPES.join(', ')}`, { parameter: 'type' });
    }
    // The decoded length must be exact for the type (OAS 5021-5031); the point checks stay with the device.
    const pubkey = validatePubkey(params.pubkey, 'pubkey', { bytes: IMPORT_PUBKEY_BYTES[params.type] });
    const body: Record<string, unknown> = { label, pubkey: bytesToBase64(pubkey), type: params.type };
    const mode = keyMode(params.type, params.mode, IMPORT_KEY_MODES);
    if (mode !== undefined) body['mode'] = mode;
    const descr = validateKeyDescription(params.descr);
    if (descr !== undefined) body['descr'] = bytesToBase64(descr);
    try {
      return readKid(KEY_IMPORT, await invoke(this.#context, KEY_IMPORT, { body }, options));
    } catch (error) {
      // OAS 5088-5099, 5114-5118: 409 is a duplicate (same key id) among the state conflicts; 400 a refused key.
      // Only the 409: a 503 remote lock (OAS 9118-9119) is a HemDeviceStateError too and keeps its own message.
      if (error instanceof HemDeviceStateError && error.status === 409) {
        throw copyError(error, {}, `${error.message}: the key is already stored (same key id), the user part of the key storage is full, or the device is busy or not initialised`);
      }
      if (error instanceof HemBadRequestError) {
        throw copyError(error, {}, `${error.message}: the device refused the public key (it failed the device's public-key check) or another field`);
      }
      throw error;
    }
  }

  // implements: REQ-KEY-009
  async derive(params: DeriveKeyParams, options?: CallOptions): Promise<string> {
    return (await this.#derive(params, false, options)).kid;
  }

  // implements: REQ-KEY-013
  async deriveWithRecord(params: DeriveKeyWithRecordParams, options?: CallOptions): Promise<CreatedKey> {
    const { r, kid } = await this.#derive(params, validateFlag(params?.returnPubkey, 'returnPubkey'), options);
    return readCreated(KEY_DERIVE, r, kid);
  }

  // implements: REQ-KEY-009, REQ-KEY-013, REQ-KEY-014
  async #derive(params: DeriveKeyParams, returnPubkey: boolean, options: CallOptions | undefined): Promise<{ r: ResponseObject; kid: string }> {
    // The checks follow the device's order: kid, label, type, peer, mode, descr, hkdf_salt (OAS 5178-5183).
    const kid = validateKid(params?.kid);
    const label = validateLabel(params.label);
    if (!(DERIVABLE_KEY_TYPES as readonly string[]).includes(params.type)) {
      throw new HemValidationError(`Invalid type: must be one of ${DERIVABLE_KEY_TYPES.join(', ')}`, { parameter: 'type' });
    }
    // No peer: an HMAC SHA2 parent (OAS 5142-5153); a peer pubkey is at most 70 bytes on the wire (OAS 11603-11611), capped at the largest valid one.
    const peer = optionalPeerFields(params.peer, 'peer', { maxPubkeyBytes: MAX_DERIVE_PEER_PUBKEY_BYTES });
    const body: Record<string, unknown> = { kid, label, type: params.type, ...peer };
    const mode = keyMode(params.type, params.mode, KEY_MODES);
    if (mode !== undefined) body['mode'] = mode;
    const descr = validateKeyDescription(params.descr);
    if (descr !== undefined) body['descr'] = bytesToBase64(descr);
    // implements: REQ-API-019 — a present but empty salt is 400 (OAS 11629-11636); omitted, HKDF runs without salt.
    const salt = validateOptionalBytes(params.hkdfSalt, 'hkdfSalt', MAX_DERIVE_SALT_BYTES);
    if (salt !== undefined) body['hkdf_salt'] = bytesToBase64(salt);
    // OAS 11637-11640: `true` adds pubkey to the reply; sent only when asked for, after hkdf_salt.
    if (returnPubkey) body['return_pubkey'] = true;
    let r: ResponseObject;
    let derived: string;
    try {
      r = await invoke(this.#context, KEY_DERIVE, { body }, options);
      derived = readKid(KEY_DERIVE, r);
    } catch (error) {
      // Only the 409: a 503 remote lock (OAS 9118-9119) is a HemDeviceStateError too and keeps its own message.
      if (error instanceof HemDeviceStateError && error.status === 409) {
        throw copyError(
          error,
          {},
          `${error.message}: the derived key is already stored (deriving the same key twice gives the same key id), the user part of the key storage is full, FLS is active, or the device is busy or not initialised`,
        );
      }
      if (error instanceof HemOperationFailedError && error.status === 406) {
        throw copyError(
          error,
          {},
          `${error.message}: the parent or the peer is unknown or unsuitable (not found; no ECDH flag, an HPKE-only key or another curve; a peer of the wrong length or not a valid point; without a peer, not an HMAC SHA2-256/384/512 key), or an HKDF or key storage failure`,
        );
      }
      throw error;
    }
    // Firmware 1.2.2 echoed the source key id for an unsupported target without creating a key (ARCHITECTURE.md §6 quirk 4);
    // 1.3.1 answers 400 (OAS 5170, 5249-5253). Kept as a defence: such a reply names no new key.
    if (derived === kid) {
      throw new HemProtocolError(`${KEY_DERIVE.name}: the device returned the source key id; no key was derived`, { operation: KEY_DERIVE.name });
    }
    return { r, kid: derived };
  }

  // implements: REQ-KEY-004, REQ-KEY-010
  async list(params: ListKeysParams = {}, options?: CallOptions): Promise<KeyPage> {
    const offset = params.offset === undefined ? undefined : validateOffset(params.offset, MAX_LIST_OFFSET);
    const count = params.count === undefined ? undefined : validatePageSize(params.count, 'count');
    const withPubkey = validateFlag(params.withPubkey, 'withPubkey');
    let spec = KEY_LIST;
    const values: Record<string, string> = {};
    if (withPubkey) {
      // The /pubkey segment needs both before it (OAS 4331-4347); the device's page cap is 15.
      spec = KEY_LIST_PUBKEY;
      values['offset'] = String(offset ?? 0);
      values['limit'] = String(count ?? MAX_PAGE_SIZE);
    } else if (count !== undefined) {
      spec = KEY_LIST_PAGE;
      values['offset'] = String(offset ?? 0);
      values['limit'] = String(count);
    } else if (offset !== undefined) {
      spec = KEY_LIST_OFFSET;
      values['offset'] = String(offset);
    }
    return readPage(spec, await invoke(this.#context, spec, { params: values }, options));
  }

  // implements: REQ-KEY-004, REQ-KEY-010
  async listAll(options?: ListAllKeysOptions): Promise<KeyEntry[]> {
    const { withPubkey: flag, ...call } = options ?? {};
    const withPubkey = validateFlag(flag, 'withPubkey');
    const keys: KeyEntry[] = [];
    let offset = 0;
    for (;;) {
      const page = await this.list({ offset, count: MAX_PAGE_SIZE, ...(withPubkey ? { withPubkey } : {}) }, call);
      keys.push(...page.keys);
      // `listed` counts the page slots, unreadable records included (OAS 4149-4152, 11358-11361);
      // with public keys a page also ends after 3 ML-KEM / ML-DSA keys (OAS 4349-4351): the walk goes on from offset + listed.
      offset += page.listed;
      if (page.listed <= 0 || offset >= page.total || offset > MAX_LIST_OFFSET) return keys;
    }
  }

  // implements: REQ-KEY-003, REQ-KEY-011, REQ-KEY-012
  async search(params: SearchKeysParams, options?: CallOptions): Promise<KeyPage> {
    const needle = validateSearchPattern(params?.descr);
    const match = params.match ?? 'contains';
    if (match !== 'prefix' && match !== 'suffix' && match !== 'contains') {
      throw new HemValidationError('Invalid match: must be prefix, suffix or contains', { parameter: 'match' });
    }
    const encoded = bytesToBase64(needle);
    const body: Record<string, unknown> = { descr: match === 'prefix' ? `^${encoded}` : match === 'suffix' ? `${encoded}$` : encoded };
    // The filters, in the order of the OAS example (OAS 4476-4484); each only when given.
    // `type`: one of the 24 names, never GENERIC_DER (OAS 11417-11420, 11460-11466); `mode`: one of six literals (OAS 11453-11459).
    if (params.type !== undefined) {
      if (!(KEY_TYPES as readonly string[]).includes(params.type)) {
        throw new HemValidationError(`Invalid type: must be one of ${KEY_TYPES.join(', ')}`, { parameter: 'type' });
      }
      body['type'] = params.type;
    }
    if (params.mode !== undefined) body['mode'] = validateMode(params.mode, KEY_MODES);
    if (params.offset !== undefined) body['offset'] = validateOffset(params.offset, MAX_SEARCH_OFFSET);
    if (params.limit !== undefined) body['limit'] = validatePageSize(params.limit, 'limit');
    // OAS 11467-11473: public keys only with the policy pubkey_in_search; sent only when asked for.
    if (validateFlag(params.returnPubkey, 'returnPubkey')) body['return_pubkey'] = true;
    // No match is a 200 with an empty page; a 404 is a route mismatch and stays an error (OAS 4529-4530).
    return readPage(KEY_SEARCH, await invoke(this.#context, KEY_SEARCH, { body }, options));
  }

  // implements: REQ-KEY-003
  async findByDescription(descr: Uint8Array, options?: CallOptions): Promise<KeyEntry[]> {
    const found: KeyEntry[] = [];
    let offset = 0;
    for (;;) {
      const page = await this.search({ descr, match: 'prefix', offset, limit: MAX_PAGE_SIZE }, options);
      found.push(...page.keys.filter((key) => key.descr !== undefined && bytesEqual(key.descr, descr)));
      // A search page's `listed` is its entry count; continue from offset + listed (OAS 4453-4454).
      offset += page.listed;
      if (page.listed <= 0 || page.keys.length === 0 || offset >= page.total || offset > MAX_SEARCH_OFFSET) return found;
    }
  }
}

/** Operations of this module. */
export const KEYMGMT_OPERATIONS: readonly OperationSpec[] = [
  KEY_CREATE,
  KEY_GET,
  KEY_LIST,
  KEY_LIST_OFFSET,
  KEY_LIST_PAGE,
  KEY_LIST_PUBKEY,
  KEY_SEARCH,
  KEY_DELETE,
  KEY_UPDATE,
  KEY_IMPORT,
  KEY_DERIVE,
];
