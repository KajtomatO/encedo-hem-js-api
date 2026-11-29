/**
 * Error classes of the library and the mapping of HTTP statuses onto them.
 *
 * Every failure of a public operation is an instance of {@link HemError}.
 * Error messages and properties carry only the operation name, the HTTP
 * status and the device's response body — never credentials or tokens.
 *
 * @packageDocumentation
 */

/** Stable, machine-readable identifier of an error class. */
export type HemErrorCode =
  | 'BAD_REQUEST'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'OPERATION_FAILED'
  | 'DEVICE_STATE'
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

/** The device rejected the request as malformed (HTTP 400). @since M1 */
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

/** The token lacks the required scope or role, or the device clock is not set (HTTP 403). @since M1 */
export class HemForbiddenError extends HemError {
  override name = 'HemForbiddenError';
  constructor(message: string, options?: HemErrorOptions) {
    super('FORBIDDEN', message, options);
  }
}

/** The device refused or failed to perform the operation (HTTP 406). @since M1 */
export class HemOperationFailedError extends HemError {
  override name = 'HemOperationFailedError';
  constructor(message: string, options?: HemErrorOptions) {
    super('OPERATION_FAILED', message, options);
  }
}

/** The device is busy or in a state that does not allow the operation (HTTP 409). @since M1 */
export class HemDeviceStateError extends HemError {
  override name = 'HemDeviceStateError';
  constructor(message: string, options?: HemErrorOptions) {
    super('DEVICE_STATE', message, options);
  }
}

/** The device rejected the request's `Origin` (HTTP 412). @since M1 */
export class HemOriginRejectedError extends HemError {
  override name = 'HemOriginRejectedError';
  constructor(message: string, options?: HemErrorOptions) {
    super('ORIGIN_REJECTED', message, options);
  }
}

/** The request body exceeded the device's limit (HTTP 413). @since M1 */
export class HemPayloadTooLargeError extends HemError {
  override name = 'HemPayloadTooLargeError';
  constructor(message: string, options?: HemErrorOptions) {
    super('PAYLOAD_TOO_LARGE', message, options);
  }
}

/**
 * The operation needs HTTPS (HTTP 418), or a key-management or crypto call
 * was attempted over plain HTTP and refused before sending.
 *
 * @since M1
 */
export class HemTlsRequiredError extends HemError {
  override name = 'HemTlsRequiredError';
  constructor(message: string, options?: HemErrorOptions) {
    super('TLS_REQUIRED', message, options);
  }
}

/** The device reported an internal error (HTTP 500) or answered with any other unexpected status. @since M1 */
export class HemDeviceError extends HemError {
  override name = 'HemDeviceError';
  constructor(message: string, options?: HemErrorOptions) {
    super('DEVICE_ERROR', message, options);
  }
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
  const ErrorClass = error.constructor as StatusErrorClass;
  return new ErrorClass(message, options);
}

// Status meanings: the status table of the contract, OAS 334-358.
const statusClasses: ReadonlyMap<number, readonly [StatusErrorClass, string]> = new Map([
  [400, [HemBadRequestError, 'bad request']],
  [401, [HemUnauthenticatedError, 'unauthenticated']],
  [403, [HemForbiddenError, 'forbidden']],
  [406, [HemOperationFailedError, 'operation refused or failed']],
  [409, [HemDeviceStateError, 'device busy or in the wrong state']],
  [412, [HemOriginRejectedError, 'origin rejected']],
  [413, [HemPayloadTooLargeError, 'payload too large']],
  [418, [HemTlsRequiredError, 'TLS required']],
  [500, [HemDeviceError, 'device error']],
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
