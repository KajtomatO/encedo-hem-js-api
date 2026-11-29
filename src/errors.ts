/**
 * Error classes of the library and the mapping of HTTP statuses onto them.
 *
 * Every failure of a public operation is an instance of {@link HemError}.
 * Error messages and properties carry only the operation name, the HTTP
 * status and the device's response body — never credentials or tokens.
 *
 * @packageDocumentation
 */
import type { DefragReport } from './api/defrag.js';

/** Stable, machine-readable identifier of an error class. */
export type HemErrorCode =
  | 'BAD_REQUEST'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'OPERATION_FAILED'
  | 'DEVICE_STATE'
  | 'REMOTE_LOCK'
  | 'ORIGIN_REJECTED'
  | 'PAYLOAD_TOO_LARGE'
  | 'TLS_REQUIRED'
  | 'DEVICE_ERROR'
  | 'TIMEOUT'
  | 'UNREACHABLE'
  | 'ABORTED'
  | 'VALIDATION'
  | 'PROTOCOL'
  | 'UNSUPPORTED'
  | 'APPROVAL_REJECTED'
  | 'APPROVAL_TIMEOUT'
  | 'RELAY';

/** Optional details attached to an error. */
export interface HemErrorOptions {
  /** HTTP status of the device response, when there was one. */
  status?: number;
  /** Name of the public operation that failed, for example `keys.create`. */
  operation?: string;
  /** Response body: parsed when it was JSON, otherwise the raw text. */
  body?: unknown;
  /** Response body exactly as received, when it was not empty. */
  bodyText?: string;
  /** The underlying error, if any. */
  cause?: unknown;
  /**
   * For {@link HemUnreachableError}: whether the request had been sent in
   * full when the failure happened (see `HemUnreachableError.requestSent`).
   *
   * @since M3
   */
  requestSent?: boolean | undefined;
}

/**
 * Base class of every error the library raises.
 *
 * @since M1
 */
// implements: REQ-API-002
export class HemError extends Error {
  override name = 'HemError';
  /** Stable identifier of the error class. */
  readonly code: HemErrorCode;
  /** HTTP status of the device response; `undefined` when no response was received. */
  readonly status: number | undefined;
  /** Name of the public operation that failed. */
  readonly operation: string | undefined;
  /**
   * Response body: the parsed value when the body was JSON, the raw text
   * otherwise, `undefined` when the body was empty (the device's usual case).
   */
  readonly body: unknown;
  /** Response body exactly as received; `undefined` when it was empty. */
  readonly bodyText: string | undefined;

  constructor(code: HemErrorCode, message: string, options: HemErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.code = code;
    this.status = options.status;
    this.operation = options.operation;
    this.body = options.body;
    this.bodyText = options.bodyText;
  }

  /** Plain-object form, for structured logging. */
  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      status: this.status,
      operation: this.operation,
      body: this.body,
    };
  }
}

/**
 * The device rejected the request as malformed (HTTP 400): a body that is
 * not JSON, a required field missing or of the wrong type, bad base64 or
 * hex, a wrong decoded length, a value out of range or an invalid path
 * argument (OAS 343). Firmware 1.3.1 reports a wrong JSON type of a known
 * field as 400 (OAS 434-435). An EPA build answers every upload with 400;
 * the upload calls raise {@link HemUnsupportedError} for it instead.
 *
 * @since M1
 */
export class HemBadRequestError extends HemError {
  override name = 'HemBadRequestError';
  constructor(message: string, options?: HemErrorOptions) {
    super('BAD_REQUEST', message, options);
  }
}

/** The device refused the credentials or token (HTTP 401), also after one re-authentication. @since M1 */
export class HemUnauthenticatedError extends HemError {
  override name = 'HemUnauthenticatedError';
  constructor(message: string, options?: HemErrorOptions) {
    super('UNAUTHENTICATED', message, options);
  }
}

/**
 * The request is not permitted (HTTP 403): the token lacks the required
 * scope or role; an `/api/auth/*` endpoint that needs the clock was called
 * while it is not set; or a feature is gated by the device policy, such as
 * the raw ECDH secret without the `raw_ecdh_enabled` policy and for a key
 * without the `ECDH_RAW` flag (OAS 345, 474-477).
 *
 * @since M1
 */
export class HemForbiddenError extends HemError {
  override name = 'HemForbiddenError';
  constructor(message: string, options?: HemErrorOptions) {
    super('FORBIDDEN', message, options);
  }
}

/**
 * The device could not perform the operation (HTTP 406): a flash write of
 * the configuration failed, a cryptographic operation failed (for example
 * an RFC 3394 integrity check or a CBC padding check), an upload body ended
 * early, or an `ext/token` verification failed (OAS 348). On firmware 1.3.1
 * a missing key is {@link HemNotFoundError} (404) and a key that already
 * exists is {@link HemDeviceStateError} (409), no longer 406 (OAS 434-435).
 *
 * @since M1
 */
export class HemOperationFailedError extends HemError {
  override name = 'HemOperationFailedError';
  constructor(message: string, options?: HemErrorOptions) {
    super('OPERATION_FAILED', message, options);
  }
}

/**
 * The device's state conflicts with the request (HTTP 409): not
 * initialised or already initialised; busy — while a software install runs
 * or, on a PPA build, the disks are formatted after provisioning, every
 * `/api/` endpoint except `GET /api/system/status` and
 * `GET /api/system/version` answers 409 (OAS 157-166); the self-test
 * failure state (FLS); a key that already exists; a read-only system
 * record; or a key repository that is not ready or full (OAS 349). Retry a
 * busy device later; the other meanings need a change of state first. A
 * remotely locked device raises the subclass {@link HemRemoteLockError}, a
 * refused key-storage reclaim the subclass {@link HemDefragRefusedError}.
 *
 * @since M1
 */
export class HemDeviceStateError extends HemError {
  override name = 'HemDeviceStateError';
  constructor(message: string, options?: HemErrorOptions) {
    super('DEVICE_STATE', message, options);
  }
}

/**
 * The key-storage reclaim start was refused because live records fail their
 * record check (HTTP 409 with the reclaim report, OAS 4099-4108): the
 * device deletes nothing on its own. Code `DEVICE_STATE`; it extends
 * {@link HemDeviceStateError}. {@link HemDefragRefusedError.report} is the
 * parsed report (`invalid` > 0); `body` keeps the device's JSON. Raised only
 * by `system.defragStart`.
 *
 * @since M4
 */
export class HemDefragRefusedError extends HemDeviceStateError {
  override name = 'HemDefragRefusedError';
  /** The reclaim report the device sent with the refusal. */
  readonly report: DefragReport;
  constructor(message: string, options: HemErrorOptions & { report: DefragReport }) {
    const { report, ...rest } = options;
    super(message, rest);
    this.report = report;
  }
}

/**
 * The device rejected the request's `Origin` (HTTP 412): it is not in the
 * device's CORS allow-list (OAS 180-183). Firmware 1.3.1 sends no
 * `Access-Control-Allow-Origin` with this reply, so a browser page on
 * another origin cannot read it: there the call fails with
 * {@link HemUnreachableError} instead, and other runtimes see this class.
 *
 * @since M1
 */
export class HemOriginRejectedError extends HemError {
  override name = 'HemOriginRejectedError';
  constructor(message: string, options?: HemErrorOptions) {
    super('ORIGIN_REJECTED', message, options);
  }
}

/**
 * The request exceeded a device size limit (HTTP 413): a JSON body over
 * 7300 bytes, an upload without a file name or over 16 MiB, or a firmware
 * image of 3 MiB or more (OAS 107-108, 352). The library checks these
 * limits before sending, so this normally comes only from a device whose
 * limits differ.
 *
 * @since M1
 */
export class HemPayloadTooLargeError extends HemError {
  override name = 'HemPayloadTooLargeError';
  constructor(message: string, options?: HemErrorOptions) {
    super('PAYLOAD_TOO_LARGE', message, options);
  }
}

/**
 * The operation needs HTTPS (HTTP 418), or a key-management or crypto call
 * was attempted over plain HTTP and refused before sending. Firmware 1.3.1
 * answers 418 for every `/api/keymgmt/*` and `/api/crypto/*` endpoint, and
 * for the key attestation, over plain HTTP (OAS 289-296, 354); the library
 * refuses these calls on an `http:` client without sending them.
 *
 * @since M1
 */
export class HemTlsRequiredError extends HemError {
  override name = 'HemTlsRequiredError';
  constructor(message: string, options?: HemErrorOptions) {
    super('TLS_REQUIRED', message, options);
  }
}

/**
 * The device reported an internal error (HTTP 500: memory allocation, JWT or
 * JSON building, secure element or repository write, OAS 355) or answered
 * with any other status the library has no class for, the raw `status` kept:
 * among them 405 (method), 411 (no `Content-Length`), 414 (URI over 1024
 * characters) and 501 (`Transfer-Encoding` sent) (OAS 347, 350, 353, 356).
 * A device 404 raises the subclass {@link HemNotFoundError}.
 *
 * @since M1
 */
export class HemDeviceError extends HemError {
  override name = 'HemDeviceError';
  constructor(message: string, options?: HemErrorOptions) {
    super('DEVICE_ERROR', message, options);
  }
}

/**
 * The device has no such object or path (HTTP 404): a key, KID or log file
 * that does not exist, or a path the device does not serve (OAS 346,
 * 434-435). Code `NOT_FOUND`. It extends {@link HemDeviceError}, so an
 * `instanceof HemDeviceError` check written for 0.2.1, where a 404 was a
 * plain `HemDeviceError`, still catches it. Operations that exist only on
 * a PPA (mass-storage) build turn a 404 into {@link HemUnsupportedError}
 * instead, with this error as its `cause`.
 *
 * @since M4
 */
export class HemNotFoundError extends HemDeviceError {
  override name = 'HemNotFoundError';
  override readonly code: HemErrorCode = 'NOT_FOUND';
}

/**
 * The device is remotely locked (HTTP 503): after a check-in whose backend
 * reply carried the soft-brick action `B`, the device closes its listeners
 * until the next power-up and refuses every request other than
 * `/api/system/checkin` on a connection still open (OAS 357, 1927-1932).
 * Code `REMOTE_LOCK`. It extends {@link HemDeviceStateError}. A power cycle
 * is needed; a later check-in with the lock action `L` replaces the 503 with
 * the 409 of the self-test failure state. The defragmentation calls also
 * answer 503 when the device cannot allocate their work buffers now (about
 * 144 KB, OAS 4008-4014, 4116-4120): `system.defragCheck` and
 * `system.defragStart` raise this class for it with a message naming both
 * readings, and the RAM reading is retried later.
 *
 * @since M4
 */
export class HemRemoteLockError extends HemDeviceStateError {
  override name = 'HemRemoteLockError';
  override readonly code: HemErrorCode = 'REMOTE_LOCK';
}

/** The call's time limit elapsed before the device answered. @since M1 */
export class HemTimeoutError extends HemError {
  override name = 'HemTimeoutError';
  constructor(message: string, options?: HemErrorOptions) {
    super('TIMEOUT', message, options);
  }
}

/**
 * The device could not be reached: `fetch` rejected (connection, DNS, TLS),
 * or the connection dropped before the response was read.
 *
 * @since M1
 */
export class HemUnreachableError extends HemError {
  override name = 'HemUnreachableError';
  /**
   * Whether the request had been sent in full when the failure happened:
   * `true` when the connection dropped afterwards (the device may have acted
   * on it), `false` when it failed before anything was sent, `undefined`
   * when the `fetch` in use cannot tell — a browser's `fetch` cannot; the
   * library's Node.js transport can.
   *
   * @since M3
   */
  readonly requestSent: boolean | undefined;
  constructor(message: string, options?: HemErrorOptions) {
    super('UNREACHABLE', message, options);
    this.requestSent = options?.requestSent;
  }
}

/** The caller's `AbortSignal` fired. @since M1 */
export class HemAbortError extends HemError {
  override name = 'HemAbortError';
  constructor(message: string, options?: HemErrorOptions) {
    super('ABORTED', message, options);
  }
}

/** An input violates a documented limit; nothing was sent. @since M1 */
export class HemValidationError extends HemError {
  override name = 'HemValidationError';
  /** Name of the offending parameter. */
  readonly parameter: string | undefined;
  constructor(message: string, options: HemErrorOptions & { parameter?: string } = {}) {
    super('VALIDATION', message, options);
    this.parameter = options.parameter;
  }
}

/** A success response is missing a required field or cannot be parsed. @since M1 */
export class HemProtocolError extends HemError {
  override name = 'HemProtocolError';
  constructor(message: string, options?: HemErrorOptions) {
    super('PROTOCOL', message, options);
  }
}

/** The operation does not exist on this hardware, or the runtime lacks a required capability. @since M1 */
export class HemUnsupportedError extends HemError {
  override name = 'HemUnsupportedError';
  constructor(message: string, options?: HemErrorOptions) {
    super('UNSUPPORTED', message, options);
  }
}

/** A mobile-app approval request was denied. @since M1 */
export class HemApprovalRejectedError extends HemError {
  override name = 'HemApprovalRejectedError';
  constructor(message: string, options?: HemErrorOptions) {
    super('APPROVAL_REJECTED', message, options);
  }
}

/** A mobile-app approval request was not answered in time. @since M1 */
export class HemApprovalTimeoutError extends HemError {
  override name = 'HemApprovalTimeoutError';
  constructor(message: string, options?: HemErrorOptions) {
    super('APPROVAL_TIMEOUT', message, options);
  }
}

/**
 * A cloud relay call failed: the relay endpoint (by default on
 * `api.encedo.com`) answered with an unexpected status or reply, or could
 * not be reached (`cause` holds the `fetch` error). `status` and `body`
 * describe the relay's response, not the device's.
 *
 * @since M1
 */
export class HemRelayError extends HemError {
  override name = 'HemRelayError';
  constructor(message: string, options?: HemErrorOptions) {
    super('RELAY', message, options);
  }
}

type StatusErrorClass = new (message: string, options?: HemErrorOptions) => HemError;

/**
 * A copy of `error` of the same class, with the given details replaced and
 * optionally a new message. Error properties are read-only, so attaching a
 * cause or naming the operation after the fact means copying.
 */
export function copyError(error: HemError, overrides: HemErrorOptions, message: string = error.message): HemError {
  const options: HemErrorOptions = {};
  if (error.status !== undefined) options.status = error.status;
  if (error.operation !== undefined) options.operation = error.operation;
  if (error.body !== undefined) options.body = error.body;
  if (error.bodyText !== undefined) options.bodyText = error.bodyText;
  if (error.cause !== undefined) options.cause = error.cause;
  if (error instanceof HemUnreachableError && error.requestSent !== undefined) options.requestSent = error.requestSent;
  Object.assign(options, overrides);
  if (error.constructor === HemError) return new HemError(error.code, message, options);
  if (error instanceof HemDefragRefusedError) return new HemDefragRefusedError(message, { ...options, report: error.report });
  const ErrorClass = error.constructor as StatusErrorClass;
  return new ErrorClass(message, options);
}

// Status meanings: the status table of the contract, OAS 334-358, after the
// 1.3.1 clean-up "not found -> 404, device state -> 409, wrong JSON type of a
// known field -> 400" (OAS 434-435). Every status not listed (405, 411, 414,
// 501, …) is HemDeviceError with the raw status.
const statusClasses: ReadonlyMap<number, readonly [StatusErrorClass, string]> = new Map([
  [400, [HemBadRequestError, 'bad request']],
  [401, [HemUnauthenticatedError, 'unauthenticated']],
  [403, [HemForbiddenError, 'forbidden']],
  [404, [HemNotFoundError, 'not found']],
  [406, [HemOperationFailedError, 'operation failed']],
  [409, [HemDeviceStateError, 'device busy or in a conflicting state']],
  [412, [HemOriginRejectedError, 'origin rejected']],
  [413, [HemPayloadTooLargeError, 'payload too large']],
  [418, [HemTlsRequiredError, 'TLS required']],
  [500, [HemDeviceError, 'device error']],
  [503, [HemRemoteLockError, 'device remotely locked']],
]);

/**
 * Read an error response's body without ever failing: empty → nothing,
 * JSON → parsed value, anything else → the raw text.
 */
function parseErrorBody(text: string): { body?: unknown; bodyText?: string } {
  if (text.trim() === '') return {};
  try {
    return { body: JSON.parse(text) as unknown, bodyText: text };
  } catch {
    return { body: text, bodyText: text };
  }
}

/**
 * Map a non-success status and the response's body text to its error class.
 * The status alone decides the class; the body is attached when there is
 * one, and is never required to be present or well-formed.
 */
// implements: REQ-API-002, REQ-API-003
export function errorFromStatus(status: number, bodyText: string, operation: string): HemError {
  const [ErrorClass, meaning] = statusClasses.get(status) ?? [HemDeviceError, 'unexpected status'];
  return new ErrorClass(`${operation}: HTTP ${status} (${meaning})`, { status, operation, ...parseErrorBody(bodyText) });
}
