/**
 * The binding core shared by every API group: an operation is described as
 * data, and one pipeline validates, serialises, sends, parses tolerantly and
 * maps errors.
 *
 * @packageDocumentation
 */
import { base64ToBytes, hexToBytes } from '../codec/base64.js';
import { utf8Decode } from '../codec/utf8.js';
import { validateBodySize } from '../codec/validate.js';
import { checkScope } from '../auth/scope.js';
import { HemError, type HemErrorOptions, HemProtocolError, HemTlsRequiredError, HemUnreachableError, HemUnsupportedError, copyError } from '../errors.js';
import { type CallOptions, type Transport, type TransportResponse, validateRequestId } from '../transport/transport.js';

/** API group of an operation, as in the reference. */
export type ApiGroup = 'auth' | 'system' | 'keymgmt' | 'crypto' | 'logger' | 'storage';

/** The `scope` of an operation that accepts any valid token and no particular scope (OAS 252-257). */
export const ANY_TOKEN = 'any';

/**
 * Description of one device operation. The public method that runs it
 * states, in its TSDoc, the token scope (`Token scope: …`: "none" when
 * `scope` is `null`, "any valid token" for {@link ANY_TOKEN}, every value
 * joined by "and" for a set) and the milestone that introduced it
 * (`Introduced in M<n>.`); a test checks this against the emitted
 * declarations.
 */
// implements: REQ-API-007
export interface OperationSpec {
  /** Public name, `<namespace>.<method>`, used in errors. */
  readonly name: string;
  readonly group: ApiGroup;
  readonly method: 'GET' | 'POST' | 'DELETE';
  /** Path template; `{param}` is replaced by the URL-encoded parameter. */
  readonly path: string;
  /**
   * Token scope template; an array when the operation needs several values
   * in one token (X-Wing, HPKE with `ext_kid`, OAS 7197-7198,
   * 7376-7377); {@link ANY_TOKEN} for an operation that accepts any valid
   * token (OAS 252-257); `null` for an operation that takes no token.
   */
  readonly scope: string | readonly string[] | null;
  /** Refused before sending unless the device URL is `https:`; an invocation may override it. */
  readonly tlsOnly: boolean;
  /** Response fields the reference marks as required. */
  readonly required: readonly string[];
  /** The success response is documented as empty. */
  readonly emptyResponse?: boolean;
  /**
   * The request or response carries secrets (login proof, token): errors of
   * this operation never carry the response body or an underlying cause.
   */
  readonly sensitive?: boolean;
  /**
   * Exists only on a PPA build, the one with mass storage (OAS 26-35); an
   * EPA answers such a route with 404 (OAS 78, 346), which becomes
   * `HemUnsupportedError`, and an upload with 400 (OAS 107, see
   * {@link unsupportedUpload}). The public method's TSDoc says so.
   */
  readonly mscOnly?: boolean;
  /**
   * The device answers and then closes the connection and restarts (reboot,
   * shutdown, wipe, firmware install, USB mode): a connection that drops
   * after the request was sent is a success, and every cached token is
   * dropped afterwards, since tokens die with the restart (REQ-API-013).
   */
  readonly restarts?: boolean;
  /**
   * Unauthenticated on a factory-fresh device, authenticated afterwards
   * (REQ-SYS-017): when no token for the scope is cached and the device
   * reports itself uninitialised, the request goes without a bearer and no
   * login is attempted.
   */
  readonly freshDevice?: boolean;
  /**
   * The request carries a single-use value (the configuration nonce of a
   * user-key change, OAS 2057-2058, 10630-10639): after a 401 the dead
   * token is dropped but the request is not re-sent, so the value is
   * never sent twice; the caller repeats the whole attempt with a new value
   * (REQ-AUTH-008).
   */
  readonly singleUse?: boolean;
  /**
   * Tells apart the descriptions of one public operation on one route whose
   * token scope depends on the request (the HPKE recipient forms: `kid`,
   * `kid, ext_kid`, `pubkey`, OAS 7374-7386); the public method's TSDoc
   * lists each form's scope.
   */
  readonly variant?: string;
}

/** Runs a request with a bearer token for a scope (supplied by the session engine). */
export interface TokenProvider {
  /**
   * Run `send` with a token whose scope set holds every value of `scope` (a
   * value or a set); after a 401 `send` runs once more with a new token
   * unless `repeat` is `false`.
   */
  withToken<T>(scope: string | readonly string[], options: CallOptions, send: (bearer: string) => Promise<T>, repeat?: boolean): Promise<T>;
  /** Run `send` with any valid token (REQ-AUTH-030). */
  withAnyToken<T>(options: CallOptions, send: (bearer: string) => Promise<T>): Promise<T>;
  /** Drop every cached token whose set contains `value`; the next call for it obtains a new one. */
  forget(value: string): void;
  /** Whether a usable token covering `scope` is cached. */
  has(scope: string | readonly string[]): boolean;
  /** Whether any usable token is cached. */
  hasAny(): boolean;
  /** Drop every cached token; the credential, if any, is kept. */
  forgetAll(): void;
  /** Discard the credential and every cached token. */
  logout(): void;
}

/** Result of an operation after which the device restarts (REQ-API-013). */
export interface RestartResult {
  /**
   * `true` when the device answered 200 before closing the connection;
   * `false` when the connection dropped after the request was sent and no
   * response arrived — the device restarts either way.
   */
  readonly acknowledged: boolean;
}

/** What a binding needs from its client. */
export interface BindingContext {
  readonly transport: Transport;
  readonly tokens: TokenProvider;
}

/** A parsed JSON object from a success response. */
export type ResponseObject = Readonly<Record<string, unknown>>;

/** Replace `{name}` placeholders with values from `params`. */
export function fillTemplate(template: string, params: Readonly<Record<string, string>>, encode: boolean): string {
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined) throw new TypeError(`Missing template parameter ${name}`);
    return encode ? encodeURIComponent(value) : value;
  });
}

/** Tokens are refused when no session engine is configured. */
export const noTokens: TokenProvider = {
  withToken() {
    return Promise.reject(new HemUnsupportedError('This client has no credentials for authenticated operations'));
  },
  withAnyToken() {
    return Promise.reject(new HemUnsupportedError('This client has no credentials for authenticated operations'));
  },
  forget() {
    // Nothing is cached without a session.
  },
  has() {
    return false;
  },
  hasAny() {
    return false;
  },
  forgetAll() {
    // Nothing is cached without a session.
  },
  logout() {
    // Nothing to discard without a session.
  },
};

/**
 * Parse a success response: JSON object with every required field. Unknown
 * fields are kept and ignored by the caller.
 */
// implements: REQ-API-006
export function parseResponse(spec: OperationSpec, response: TransportResponse): ResponseObject {
  let text: string;
  try {
    text = utf8Decode(response.body);
  } catch (error) {
    throw new HemProtocolError(`${spec.name}: response body is not UTF-8`, { operation: spec.name, status: response.status, cause: error });
  }
  if (text.trim() === '') {
    if (spec.emptyResponse) return {};
    throw new HemProtocolError(`${spec.name}: response body is empty`, { operation: spec.name, status: response.status });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new HemProtocolError(`${spec.name}: response body is not valid JSON`, {
      operation: spec.name,
      status: response.status,
      bodyText: text,
      cause: error,
    });
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new HemProtocolError(`${spec.name}: response body is not a JSON object`, { operation: spec.name, status: response.status, bodyText: text });
  }
  const object = parsed as Record<string, unknown>;
  for (const field of spec.required) {
    if (object[field] === undefined || object[field] === null) {
      throw new HemProtocolError(`${spec.name}: response field "${field}" is missing`, { operation: spec.name, status: response.status, body: object });
    }
  }
  return object;
}

/** Parameters of one invocation. */
export interface Invocation {
  /** Values for the `{…}` placeholders of the path and scope templates. */
  readonly params?: Readonly<Record<string, string>>;
  /** JSON request body. */
  readonly body?: Readonly<Record<string, unknown>>;
  /** Raw request body (`application/octet-stream`), for uploads; not size-checked here. */
  readonly rawBody?: Uint8Array;
  /** `Content-Disposition` of an upload. */
  readonly contentDisposition?: string;
  /**
   * Overrides the operation's `tlsOnly` for this invocation, for an
   * endpoint whose HTTPS rule depends on the request (attestation with a
   * `kid`, OAS 292-294).
   */
  readonly tlsOnly?: boolean;
}

/**
 * Run one operation and parse its JSON response: see {@link invokeRaw}.
 */
export async function invoke(context: BindingContext, spec: OperationSpec, invocation: Invocation, options: CallOptions = {}): Promise<ResponseObject> {
  const response = await invokeRaw(context, spec, invocation, options);
  try {
    return parseResponse(spec, response);
  } catch (error) {
    throw spec.sensitive ? redact(error) : error;
  }
}

/**
 * A 404 from an operation that exists only on mass-storage hardware means
 * the device does not provide it (REQ-API-011); `alsoMeans` names any other
 * reading of the 404 for this operation. On firmware 1.3.1 the 404 arrives
 * as `HemNotFoundError` (OAS 346), which becomes the `cause`.
 */
// implements: REQ-API-011
export function unsupportedOn404(spec: OperationSpec, error: unknown, alsoMeans?: string): unknown {
  if (!spec.mscOnly || !(error instanceof HemError) || error.status !== 404) return error;
  // A binding that names a second reading converts again what invokeRaw already converted: keep the device's error as the cause.
  const cause = error instanceof HemUnsupportedError && error.cause instanceof HemError ? error.cause : error;
  const reason = alsoMeans === undefined ? 'this operation needs mass-storage hardware' : `either this operation needs mass-storage hardware, or ${alsoMeans}`;
  return new HemUnsupportedError(`${spec.name}: the device answered 404 — ${reason}`, { status: 404, operation: spec.name, cause });
}

/**
 * A 400 from an upload of a mass-storage-only operation, after the library
 * has checked the file name and size itself: an EPA build answers every
 * upload with 400 once the generic name and size checks have passed
 * (OAS 107, 3485), so the most likely reading is that the device has no
 * mass storage. The error names both readings; the `HemBadRequestError` is
 * its `cause`.
 */
// implements: REQ-API-011
export function unsupportedUpload(spec: OperationSpec, error: unknown): unknown {
  if (!spec.mscOnly || !(error instanceof HemError) || error.status !== 400) return error;
  return new HemUnsupportedError(
    `${spec.name}: the device answered 400 — either it is a build without mass storage (EPA), which refuses every upload, or it refused the request as malformed`,
    { status: 400, operation: spec.name, cause: error },
  );
}

/**
 * Run one operation: serialise and size-check the body, obtain a token when
 * the operation has a scope, send, and return the raw success response
 * (body bytes unparsed). Bindings whose response is not JSON use this
 * directly; the others go through {@link invoke}.
 */
// implements: REQ-API-005
export async function invokeRaw(context: BindingContext, spec: OperationSpec, invocation: Invocation, options: CallOptions = {}): Promise<TransportResponse> {
  // implements: REQ-NET-014 — refused before any request, including the login a token would need.
  const requestId = validateRequestId(options.requestId);
  const tlsOnly = invocation.tlsOnly ?? spec.tlsOnly;
  // implements: REQ-NET-003 — refused before any request, including the login a token would need.
  if (tlsOnly && !context.transport.secure) {
    throw new HemTlsRequiredError(`${spec.name}: refused to send over plain HTTP; the device URL must use https:`, { operation: spec.name });
  }
  const params = invocation.params ?? {};
  const path = fillTemplate(spec.path, params, true);
  const body = invocation.rawBody ?? (invocation.body === undefined ? undefined : validateBodySize(JSON.stringify(invocation.body)));
  const send = (bearer: string | undefined): Promise<TransportResponse> =>
    context.transport.send({
      operation: spec.name,
      method: spec.method,
      path,
      body,
      bearer,
      tlsOnly,
      contentDisposition: invocation.contentDisposition,
      signal: options.signal,
      timeoutMs: options.timeoutMs,
      // implements: REQ-NET-014 — on the operation's request and its repeat after a re-login; never on the login
      // (the session acquires tokens with the time limit only) nor on the status probe below.
      requestId,
    });

  try {
    // implements: REQ-AUTH-012 — an operation without a scope never gets a token, even when tokens are cached.
    if (spec.scope === null) return await send(undefined);
    if (spec.scope === ANY_TOKEN) {
      // implements: REQ-AUTH-030, REQ-SYS-017 — a cached token, else bare on an uninitialised device, else a login for keymgmt:list.
      if (spec.freshDevice && !context.tokens.hasAny() && (await deviceUninitialised(context, spec, options))) return await send(undefined);
      return await context.tokens.withAnyToken(options, (bearer) => send(bearer));
    }
    // implements: REQ-AUTH-028 — every library-chosen scope passes the grammar before any request, the probe included.
    const scope = checkScope(typeof spec.scope === 'string' ? fillTemplate(spec.scope, params, false) : spec.scope.map((value) => fillTemplate(value, params, false)));
    // implements: REQ-SYS-017 — bare on an uninitialised device; a cached token skips the probe.
    if (spec.freshDevice && !context.tokens.has(scope) && (await deviceUninitialised(context, spec, options))) return await send(undefined);
    return await context.tokens.withToken(scope.length === 1 ? (scope[0] as string) : scope, options, (bearer) => send(bearer), spec.singleUse !== true);
  } catch (error) {
    throw spec.sensitive ? redact(unsupportedOn404(spec, error)) : unsupportedOn404(spec, error);
  }
}

/**
 * Whether the device reports itself as not initialised (`inited: false` in
 * the public status reply). A failure of the probe is attributed to the
 * operation that needed it.
 */
async function deviceUninitialised(context: BindingContext, spec: OperationSpec, options: CallOptions): Promise<boolean> {
  const probe: OperationSpec = { name: spec.name, group: 'system', method: 'GET', path: '/api/system/status', scope: null, tlsOnly: false, required: [] };
  let response: TransportResponse;
  try {
    response = await context.transport.send({ operation: spec.name, method: 'GET', path: probe.path, signal: options.signal, timeoutMs: options.timeoutMs });
  } catch (error) {
    // The operation itself was never sent, whatever happened to the probe.
    throw error instanceof HemUnreachableError ? copyError(error, { requestSent: false }) : error;
  }
  return parseResponse(probe, response)['inited'] === false;
}

/**
 * Run an operation after which the device restarts: a 200 is acknowledged;
 * a connection that drops after the request went out — or while the
 * response was being read — resolves as not acknowledged; a failure before
 * anything was sent, and every error status, is still an error. Every
 * cached token is dropped afterwards.
 */
// implements: REQ-API-013
export async function invokeRestart(context: BindingContext, spec: OperationSpec, invocation: Invocation, options: CallOptions = {}): Promise<RestartResult> {
  let acknowledged: boolean;
  try {
    await invokeRaw(context, spec, invocation, options);
    acknowledged = true;
  } catch (error) {
    // A drop of the login (or a check-in) before the operation was sent is an error: nothing was requested.
    if (!(error instanceof HemUnreachableError) || error.requestSent === false || error.operation !== spec.name) throw error;
    acknowledged = error.status !== undefined;
  }
  context.tokens.forgetAll();
  return { acknowledged };
}

/**
 * The same error without the response body and without its cause (a JSON
 * parse error quotes the text it failed on), for operations whose responses
 * carry secrets.
 */
// implements: REQ-API-009
export function redact(error: unknown): unknown {
  if (!(error instanceof HemError) || (error.body === undefined && error.bodyText === undefined && error.cause === undefined)) return error;
  const options: HemErrorOptions = {};
  if (error.status !== undefined) options.status = error.status;
  if (error.operation !== undefined) options.operation = error.operation;
  const ErrorClass = error.constructor as new (message: string, options?: HemErrorOptions) => HemError;
  return new ErrorClass(error.message, options);
}

// ----- typed field readers: a field of the wrong type is a protocol error naming it -----

function wrongType(spec: OperationSpec, field: string, expected: string): HemProtocolError {
  return new HemProtocolError(`${spec.name}: response field "${field}" is not ${expected}`, { operation: spec.name });
}

export function readString(spec: OperationSpec, object: ResponseObject, field: string): string {
  const value = object[field];
  if (typeof value !== 'string') throw wrongType(spec, field, 'a string');
  return value;
}

export function readNumber(spec: OperationSpec, object: ResponseObject, field: string): number {
  const value = object[field];
  if (typeof value !== 'number' || !Number.isFinite(value)) throw wrongType(spec, field, 'a number');
  return value;
}

export function readInteger(spec: OperationSpec, object: ResponseObject, field: string): number {
  const value = readNumber(spec, object, field);
  if (!Number.isInteger(value)) throw wrongType(spec, field, 'an integer');
  return value;
}

export function readBoolean(spec: OperationSpec, object: ResponseObject, field: string): boolean {
  const value = object[field];
  if (typeof value !== 'boolean') throw wrongType(spec, field, 'a boolean');
  return value;
}

/** A base64 field (either alphabet, padding optional) as bytes. */
export function readBase64(spec: OperationSpec, object: ResponseObject, field: string): Uint8Array {
  try {
    return base64ToBytes(readString(spec, object, field), `field "${field}"`);
  } catch (error) {
    if (error instanceof HemProtocolError && error.operation === spec.name) throw error;
    throw new HemProtocolError(`${spec.name}: response field "${field}" is not valid base64`, { operation: spec.name, cause: error });
  }
}

/** A hexadecimal field as bytes. */
export function readHex(spec: OperationSpec, object: ResponseObject, field: string): Uint8Array {
  try {
    return hexToBytes(readString(spec, object, field), `field "${field}"`);
  } catch (error) {
    if (error instanceof HemProtocolError && error.operation === spec.name) throw error;
    throw new HemProtocolError(`${spec.name}: response field "${field}" is not valid hexadecimal`, { operation: spec.name, cause: error });
  }
}

export function readStringArray(spec: OperationSpec, object: ResponseObject, field: string): string[] {
  const value = object[field];
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) throw wrongType(spec, field, 'an array of strings');
  return [...value] as string[];
}

/** Read an optional field with `reader`; `undefined` when absent. */
export function optional<T>(
  reader: (spec: OperationSpec, object: ResponseObject, field: string) => T,
  spec: OperationSpec,
  object: ResponseObject,
  field: string,
): T | undefined {
  return object[field] === undefined || object[field] === null ? undefined : reader(spec, object, field);
}
