/**
 * Audit-log bindings (M2; reworked M4 for firmware 1.3.1): the device log
 * key and its proof, with a caller challenge and a local check, the paged
 * file listing, and the file download. The log files themselves are never
 * parsed: every line is signed over its exact bytes.
 *
 * @packageDocumentation
 */
import { bytesToBase64Url } from '../codec/base64.js';
import { ed25519Verify } from '../crypto/webcrypto.js';
import { HemProtocolError, HemUnreachableError, HemValidationError } from '../errors.js';
import type { CallOptions } from '../transport/transport.js';
import { explainStatus } from './auth.js';
import {
  type BindingContext,
  type OperationSpec,
  type ResponseObject,
  invoke,
  invokeRaw,
  optional,
  readBase64,
  readInteger,
  readString,
  readStringArray,
  unsupportedOn404,
} from './core.js';

export const LOGGER_KEY: OperationSpec = {
  name: 'logger.key',
  group: 'logger',
  method: 'GET',
  path: '/api/logger/key',
  scope: 'logger:get',
  tlsOnly: false,
  required: ['key', 'nonce', 'nonce_signed'],
};

export const LOGGER_KEY_NONCE: OperationSpec = { ...LOGGER_KEY, name: 'logger.keyChallenge', path: '/api/logger/key/{nonce}' };

export const LOGGER_LIST: OperationSpec = {
  name: 'logger.list',
  group: 'logger',
  method: 'GET',
  path: '/api/logger/list',
  scope: 'logger:get',
  tlsOnly: false,
  // `LoggerListReply` (OAS 12809-12811).
  required: ['offset', 'total', 'listed', 'id'],
  mscOnly: true,
};

export const LOGGER_LIST_OFFSET: OperationSpec = { ...LOGGER_LIST, path: '/api/logger/list/{offset}' };

export const LOGGER_LIST_OFFSET_LIMIT: OperationSpec = { ...LOGGER_LIST, path: '/api/logger/list/{offset}/{limit}' };

export const LOGGER_FILE: OperationSpec = {
  name: 'logger.download',
  group: 'logger',
  method: 'GET',
  path: '/api/logger/{file}',
  scope: 'logger:get',
  tlsOnly: false,
  required: [],
  mscOnly: true,
};

/** Operations of this module. */
export const LOGGER_OPERATIONS: readonly OperationSpec[] = [LOGGER_KEY, LOGGER_KEY_NONCE, LOGGER_LIST, LOGGER_LIST_OFFSET, LOGGER_LIST_OFFSET_LIMIT, LOGGER_FILE];

/** Largest number of file ids one listing returns; a larger `limit` is capped to it by the device (OAS 9071-9076). */
export const MAX_LOG_IDS_PER_PAGE = 128;

/**
 * The ASCII label the device log key signs in front of the nonce in
 * `nonce_signed` (21 bytes, no terminator; OAS 512-513, 7999-8003). It keeps
 * this proof apart from the log header certificate, where the same key signs
 * a raw 32-byte per-file key. Firmware 1.2.2 signed the raw nonce.
 */
// implements: REQ-SYS-041
export const LOGGER_KEY_PROOF_LABEL = 'encedo-logger-key:v1:';

/** Shortest and longest caller challenge of `GET /api/logger/key/{nonce}`, in bytes (OAS 9050-9062). */
const CHALLENGE_BYTES = { min: 32, max: 64 } as const;

/** Largest offset or limit of a listing: at most 9 significant digits (OAS 9064-9076). */
const MAX_LIST_NUMBER = 999_999_999;

const LOG_FILE_ID = /^[0-9a-fA-F]{8}$/;

/** Result of {@link LoggerApi.key} and {@link LoggerApi.keyChallenge}. */
export interface LoggerKey {
  /**
   * Ed25519 public key of the device log key (32 bytes). It certifies the
   * per-file signing keys in the header lines of the log files.
   */
  readonly key: Uint8Array;
  /**
   * The signed nonce: the device's own 32-byte time-based nonce
   * ({@link LoggerApi.key}), or the caller's 32- to 64-byte challenge echoed
   * back ({@link LoggerApi.keyChallenge}).
   */
  readonly nonce: Uint8Array;
  /**
   * Ed25519 signature by `key` (64 bytes) over {@link LOGGER_KEY_PROOF_LABEL}
   * followed by `nonce` (firmware 1.3.1; OAS 512-513, 12799-12807); check it
   * with {@link verifyLoggerKeyProof}.
   */
  readonly nonceSigned: Uint8Array;
}

/** Parameters of {@link LoggerApi.list}. */
export interface ListLogsParams {
  /** Position in the listing of downloadable files to start from, 0 to 999 999 999; default 0. */
  offset?: number | undefined;
  /**
   * Largest number of ids to return, 1 to 999 999 999; the device caps it at
   * 128 ({@link MAX_LOG_IDS_PER_PAGE}). Default: 128.
   */
  limit?: number | undefined;
}

/** Result of {@link LoggerApi.list}. */
export interface LogFileList {
  /** The offset the page starts at, as the device echoes it. */
  readonly offset: number;
  /**
   * Number of downloadable log files: `<id>.log` files only, without
   * `log.tmp` and without the file of the current session (OAS 12817-12820).
   * Not the number of ids on this page.
   */
  readonly total: number;
  /** Number of ids on this page, as the device reports it. */
  readonly listed: number;
  /** Log-file ids on this page, 8 lower-case hexadecimal characters each (the power-up time; one file per power-up). */
  readonly ids: readonly string[];
  /** Id of the oldest downloadable file; present only when `total` is above 0. */
  readonly oldest?: string;
  /** Id of the newest downloadable file (normally the previous session); present only when `total` is above 0. */
  readonly newest?: string;
  /**
   * Id of the file of the current session, once it exists under its time
   * name. It is never listed and cannot be downloaded while it is open
   * (409, `HemDeviceStateError`).
   */
  readonly current?: string;
}

/** Result of {@link LoggerApi.download}: one audit-log file, untouched. */
export interface LogFile {
  /** The file id, 8 lower-case hexadecimal characters. */
  readonly id: string;
  /** The file content exactly as the device sent it. */
  readonly bytes: Uint8Array;
  /** The content type the device declared, when it did. */
  readonly contentType?: string;
  /** The content decoded as UTF-8 text; the file is pipe-delimited text (format v2, see {@link LoggerApi.download}). */
  text(): string;
}

/** `client.logger`: the device's audit log. */
export interface LoggerApi {
  /**
   * The device log key and a proof that the device holds it: the Ed25519
   * public key of the device log key, which certifies the per-file signing
   * keys in the log header lines, a fresh 32-byte time-based device nonce,
   * and `nonceSigned`, the signature by that key over
   * `encedo-logger-key:v1:` followed by the nonce (firmware 1.3.1; 1.2.2
   * signed the raw nonce; OAS 512-513, 7999-8003). Check the proof locally
   * with {@link verifyLoggerKeyProof}. The device chooses the nonce, so the
   * proof can be replayed: for a challenge-response proof use
   * {@link LoggerApi.keyChallenge}. Exists on both builds (PPA and EPA; an
   * EPA publishes its log over MQTT). Log files written before the key
   * derivation changed (DEV-501) verify only against the previous key
   * (OAS 8015-8017).
   *
   * Device call: `GET /api/logger/key`.
   *
   * @throws HemDeviceStateError (409) when the device is not initialised, or a software install or disk format is in progress (OAS 8042).
   * @remarks Token scope: `logger:get`. Introduced in M2.
   */
  key(options?: CallOptions): Promise<LoggerKey>;

  /**
   * The device log key with a proof over the caller's challenge: the device
   * signs `encedo-logger-key:v1:` followed by `challenge` (32 to 64 bytes,
   * sent in the path as base64url without padding) instead of its own
   * nonce, so the proof shows that the device holds the log key now
   * (challenge-response, as with the attestation nonce; OAS 8047-8062,
   * 9050-9062). The reply's `nonce` is the echoed challenge; a reply that
   * echoes anything else raises `HemProtocolError`. Check the proof locally
   * with {@link verifyLoggerKeyProof}, passing the challenge as the
   * expected nonce. Use a fresh random challenge for every proof. Exists on
   * both builds.
   *
   * Device call: `GET /api/logger/key/{nonce}`.
   *
   * @throws HemValidationError when `challenge` is not 32 to 64 bytes; nothing is sent.
   * @throws HemDeviceStateError (409) when the device is not initialised, or a software install or disk format is in progress.
   * @remarks Token scope: `logger:get`. Introduced in M4.
   */
  keyChallenge(challenge: Uint8Array, options?: CallOptions): Promise<LoggerKey>;

  /**
   * One page of audit-log file ids with the listing statistics. There is
   * one file per power-up, named by its power-up time, so sorting the ids
   * gives the time order. `total` counts the downloadable files only — not
   * `log.tmp` and not the file of the current session, whose id is
   * `current` and which cannot be downloaded while it is open (firmware
   * 1.3.1; 1.2.2 counted every directory entry; OAS 8090-8104,
   * 12817-12820). To read every id, page with `offset` until it reaches
   * `total` or a page comes back empty; an offset past the end gives an
   * empty page. `limit` sets the page size (the device caps it at 128).
   * Ids of either case are returned in lower case, the case
   * `logger.download` sends. Needs mass-storage hardware (a PPA build): an
   * EPA answers 404 and this raises `HemUnsupportedError`; the 404 can also
   * mean an internal allocation failure of the device (OAS 8140).
   *
   * Device calls: `GET /api/logger/list`, `/list/{offset}` or
   * `/list/{offset}/{limit}`, chosen from the parameters (with a `limit`
   * and no `offset`, the offset is 0).
   *
   * @throws HemValidationError when `offset` is not a whole number from 0 to 999 999 999, or `limit` not one from 1 to 999 999 999; nothing is sent.
   * @throws HemDeviceStateError (409) when the device is not initialised, or a software install or disk format is in progress.
   * @remarks Token scope: `logger:get`. Introduced in M2.
   */
  list(params?: ListLogsParams, options?: CallOptions): Promise<LogFileList>;

  /**
   * One audit-log file, byte for byte as the device sent it, with a text
   * view; no line is parsed, because every line is signed over its exact
   * bytes. Verifying the file is the caller's job. Format v2 (firmware
   * 1.3.1, OAS 442, 8239-8261): a first line `# <firmware name>`, then
   * lines `<seq>|<ts>|<type>|<result>|<subject>|<data>|<sig>` ending in
   * CRLF, each signed (Ed25519, `sig` over the line up to and including the
   * last `|`) with a per-file key; a header line (type 0, subject `v2`)
   * carries that key and the device log key's signature over it
   * ({@link LoggerApi.key}), and the per-file key rotates at every power-up
   * and UTC day change, so each file verifies on its own.
   *
   * The file of the current session is open for writing and cannot be
   * read: 409, `HemDeviceStateError`, which also means a device that is not
   * initialised or busy (OAS 8235-8237, 8329; firmware 1.2.2 answered 406).
   * An I/O error of the device can cut the body short of the
   * `Content-Length` it announced (OAS 8299-8303): such a transfer raises
   * `HemProtocolError` instead of returning a truncated file, whether the
   * transport loses the connection while reading the body (the built-in
   * Node.js transport and `fetch`; the cause is the transport's
   * `HemUnreachableError`) or hands over a body shorter than the
   * `Content-Length` (a substituted `fetch`). Download the file again. Needs
   * mass-storage hardware (a PPA build): the device answers 404 both on an
   * EPA and for an unknown file id, so `HemUnsupportedError` names both
   * causes (OAS 8328).
   *
   * Device call: `GET /api/logger/{file}`.
   *
   * @throws HemValidationError when `fileId` is not exactly 8 hexadecimal characters; nothing is sent.
   * @throws HemDeviceStateError (409) for the file of the current session, or a device that is not initialised or busy.
   * @throws HemProtocolError when the transfer was cut after a success status: the connection dropped while reading the body, or the body is shorter than the announced `Content-Length`.
   * @remarks Token scope: `logger:get`. Introduced in M2.
   */
  download(fileId: string, options?: CallOptions): Promise<LogFile>;
}

/** The device-state 409 of every logger route (OAS 8012-8014, 8113-8115, 8297-8298). */
const LOGGER_STATE_CONFLICT = 'the device is not initialised, or a software install or disk format is in progress';

const KEY_MEANINGS: Readonly<Partial<Record<number, string>>> = { 409: LOGGER_STATE_CONFLICT };
const CHALLENGE_MEANINGS: Readonly<Partial<Record<number, string>>> = { 400: 'the device refused the challenge (OAS 8075)', 409: LOGGER_STATE_CONFLICT };
const FILE_MEANINGS: Readonly<Partial<Record<number, string>>> = {
  409: `the file is the log of the current session, open for writing and not readable until the next power-up; or ${LOGGER_STATE_CONFLICT} (OAS 8329)`,
};

function validateListNumber(value: unknown, parameter: 'offset' | 'limit', min: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > MAX_LIST_NUMBER) {
    throw new HemValidationError(`Invalid ${parameter}: must be a whole number from ${min} to 999 999 999`, { parameter });
  }
  return value;
}

/** A caller challenge for the logger key: bytes, 32 to 64 of them (OAS 9050-9062). */
// implements: REQ-SYS-040
function validateChallenge(value: unknown, parameter = 'challenge'): Uint8Array {
  if (!(value instanceof Uint8Array) || value.length < CHALLENGE_BYTES.min || value.length > CHALLENGE_BYTES.max) {
    throw new HemValidationError(`Invalid ${parameter}: must be a Uint8Array of ${CHALLENGE_BYTES.min} to ${CHALLENGE_BYTES.max} bytes`, { parameter });
  }
  return value;
}

/** A log-file id: exactly 8 hexadecimal characters, either case (OAS 9078-9085), returned in lower case. */
// implements: REQ-SYS-011
export function validateLogFileId(fileId: unknown, parameter = 'file'): string {
  if (typeof fileId !== 'string' || !LOG_FILE_ID.test(fileId)) {
    throw new HemValidationError(`Invalid ${parameter}: must be exactly 8 hexadecimal characters`, { parameter });
  }
  return fileId.toLowerCase();
}

/** A file id from the device: 8 hex digits of either case (OAS 12838-12843), in lower case. */
function readFileId(spec: OperationSpec, field: string, id: string): string {
  if (!LOG_FILE_ID.test(id)) throw new HemProtocolError(`${spec.name}: response field "${field}" holds "${id}", not an 8-hex-digit file id`, { operation: spec.name });
  return id.toLowerCase();
}

// implements: REQ-SYS-010
function readList(spec: OperationSpec, r: ResponseObject): LogFileList {
  const ids = readStringArray(spec, r, 'id').map((id) => readFileId(spec, 'id', id));
  const list: { -readonly [K in keyof LogFileList]: LogFileList[K] } = {
    offset: readInteger(spec, r, 'offset'),
    total: readInteger(spec, r, 'total'),
    listed: readInteger(spec, r, 'listed'),
    ids,
  };
  for (const field of ['oldest', 'newest', 'current'] as const) {
    const value = optional(readString, spec, r, field);
    if (value !== undefined) list[field] = readFileId(spec, field, value);
  }
  return list;
}

function readKey(spec: OperationSpec, r: ResponseObject): LoggerKey {
  return { key: readBase64(spec, r, 'key'), nonce: readBase64(spec, r, 'nonce'), nonceSigned: readBase64(spec, r, 'nonce_signed') };
}

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, i) => byte === b[i]);

/**
 * Whether a logger key reply proves itself: `nonceSigned` is a valid Ed25519
 * signature by `key` over {@link LOGGER_KEY_PROOF_LABEL} followed by `nonce`
 * (firmware 1.3.1; OAS 512-513, 7999-8003, 12799-12807). No device request
 * is made. Pass the challenge sent to {@link LoggerApi.keyChallenge} as
 * `expectedNonce`; a reply whose `nonce` differs from it is reported as not
 * valid. A key that is not 32 bytes or a signature that is not 64 bytes is
 * not valid either. A valid proof shows that whoever answered holds the
 * private key of `key`; whether `key` is the device you expect is the
 * caller's to establish. The checked key is the trust anchor for verifying
 * downloaded log files, which stays the caller's job.
 *
 * Uses Web Crypto Ed25519, which not every browser provides: where the
 * runtime lacks it, this raises `HemUnsupportedError`.
 *
 * @throws HemValidationError when `reply` or `expectedNonce` does not hold `Uint8Array` values.
 * @throws HemUnsupportedError when the runtime's Web Crypto has no Ed25519.
 */
// implements: REQ-SYS-041
export async function verifyLoggerKeyProof(reply: LoggerKey, expectedNonce?: Uint8Array): Promise<boolean> {
  const { key, nonce, nonceSigned } = (reply ?? {}) as Partial<LoggerKey>;
  for (const [name, value] of [['key', key], ['nonce', nonce], ['nonceSigned', nonceSigned]] as const) {
    if (!(value instanceof Uint8Array)) throw new HemValidationError(`Invalid reply: ${name} must be a Uint8Array`, { parameter: 'reply' });
  }
  if (expectedNonce !== undefined && !(expectedNonce instanceof Uint8Array)) {
    throw new HemValidationError('Invalid expectedNonce: must be a Uint8Array', { parameter: 'expectedNonce' });
  }
  const label = new TextEncoder().encode(LOGGER_KEY_PROOF_LABEL);
  const message = new Uint8Array(label.length + (nonce as Uint8Array).length);
  message.set(label);
  message.set(nonce as Uint8Array, label.length);
  const valid = await ed25519Verify(key as Uint8Array, nonceSigned as Uint8Array, message);
  return valid && (expectedNonce === undefined || sameBytes(nonce as Uint8Array, expectedNonce));
}

/** @internal Implementation of {@link LoggerApi}. */
export class LoggerApiImpl implements LoggerApi {
  readonly #context: BindingContext;

  /** @internal */
  constructor(context: BindingContext) {
    this.#context = context;
  }

  // implements: REQ-SYS-009
  async key(options?: CallOptions): Promise<LoggerKey> {
    const spec = LOGGER_KEY;
    try {
      return readKey(spec, await invoke(this.#context, spec, {}, options));
    } catch (error) {
      throw explainStatus(spec.name, error, KEY_MEANINGS);
    }
  }

  // implements: REQ-SYS-040, REQ-API-004
  async keyChallenge(challenge: Uint8Array, options?: CallOptions): Promise<LoggerKey> {
    const sent = validateChallenge(challenge);
    const spec = LOGGER_KEY_NONCE;
    let reply: LoggerKey;
    try {
      // Base64url without padding in the path segment (OAS 373-376, 9050-9062).
      reply = readKey(spec, await invoke(this.#context, spec, { params: { nonce: bytesToBase64Url(sent) } }, options));
    } catch (error) {
      throw explainStatus(spec.name, error, CHALLENGE_MEANINGS);
    }
    // The device echoes the challenge as standard base64 (OAS 8053-8057).
    if (!sameBytes(reply.nonce, sent)) {
      throw new HemProtocolError(`${spec.name}: the reply's nonce is not the challenge sent (${reply.nonce.length} bytes back for ${sent.length} sent)`, { operation: spec.name });
    }
    return reply;
  }

  // implements: REQ-SYS-010, REQ-API-011
  async list(params: ListLogsParams = {}, options?: CallOptions): Promise<LogFileList> {
    const offset = params?.offset === undefined ? undefined : validateListNumber(params.offset, 'offset', 0);
    const limit = params?.limit === undefined ? undefined : validateListNumber(params.limit, 'limit', 1);
    let spec: OperationSpec;
    let values: Record<string, string>;
    if (limit !== undefined) {
      spec = LOGGER_LIST_OFFSET_LIMIT;
      values = { offset: String(offset ?? 0), limit: String(limit) };
    } else if (offset !== undefined) {
      spec = LOGGER_LIST_OFFSET;
      values = { offset: String(offset) };
    } else {
      spec = LOGGER_LIST;
      values = {};
    }
    try {
      return readList(spec, await invoke(this.#context, spec, { params: values }, options));
    } catch (error) {
      throw explainStatus(spec.name, unsupportedOn404(spec, error, 'the device failed to allocate the listing'), KEY_MEANINGS);
    }
  }

  // implements: REQ-SYS-011, REQ-API-011, REQ-API-004
  async download(fileId: string, options?: CallOptions): Promise<LogFile> {
    const id = validateLogFileId(fileId);
    const spec = LOGGER_FILE;
    let response;
    try {
      response = await invokeRaw(this.#context, spec, { params: { file: id } }, options);
    } catch (error) {
      // An I/O error of the device cuts the body short of Content-Length (OAS 8299-8303). The
      // library's transports (node:https, fetch) reject such a body while reading it, after a
      // success status: the transport reports HemUnreachableError with that status.
      if (error instanceof HemUnreachableError && error.status !== undefined && error.status >= 200 && error.status <= 299) {
        throw new HemProtocolError(`${spec.name}: the transfer was cut while reading the file (HTTP ${error.status}); the file is incomplete`, {
          operation: spec.name,
          status: error.status,
          cause: error,
        });
      }
      throw explainStatus(spec.name, unsupportedOn404(spec, error, 'there is no log file with this id'), FILE_MEANINGS);
    }
    // A fetch that hands over a short body with the announced Content-Length (a substituted fetch).
    const announced = response.headers.get('content-length');
    const encoding = response.headers.get('content-encoding');
    if (announced !== null && /^\d+$/.test(announced.trim()) && (encoding === null || encoding.trim().toLowerCase() === 'identity')) {
      const expected = Number(announced.trim());
      if (response.body.length < expected) {
        throw new HemProtocolError(`${spec.name}: the body is shorter than the device announced (${response.body.length} of ${expected} bytes); the transfer was cut and the file is incomplete`, {
          operation: spec.name,
          status: response.status,
        });
      }
    }
    const contentType = response.headers.get('content-type');
    return {
      id,
      bytes: response.body,
      ...(contentType === null ? {} : { contentType }),
      text: () => response.text(),
    };
  }
}
