/**
 * `client.auth`: the session as seen by the caller, the device calls of
 * mobile approval (M1) and of mobile-app pairing (M3).
 *
 * @packageDocumentation
 */
import { ApprovalEngine, type ApprovalDetails, type PendingApproval, type WaitOptions } from '../auth/approval.js';
import { type PairOptions, type PairingOutcome, type PairingWaitOptions, type PendingPairing, PairingEngine } from '../auth/pairing.js';
import type { PairingRelay } from '../relay/pairing.js';
import { SYSTEM_CONFIG } from './system.js';
import type { Clock } from '../auth/login.js';
import type { ClockRecovery } from '../auth/recovery.js';
import type { ApprovalRelay } from '../relay/approval.js';
import type { Role, Session, SessionInfo } from '../auth/session.js';
import { base64ToBytes, bytesToBase64 } from '../codec/base64.js';
import { HemForbiddenError, HemOperationFailedError, HemUnsupportedError, HemValidationError, copyError } from '../errors.js';
import type { CallOptions } from '../transport/transport.js';
import { AUTH_EXT_INIT, AUTH_EXT_MAC, AUTH_EXT_REQUEST, AUTH_EXT_VALIDATE, redeemReply } from './auth.js';
import { type BindingContext, type OperationSpec, invoke, readBase64, readString } from './core.js';
import { readKid } from './keymgmt.js';

/** The device's pairing request for a mobile app (pairing step 1). */
export interface PairingRequest {
  /** The pairing-request JWT the app must receive, opaque to the client; valid 24 hours. */
  readonly request: string;
  /** The device's X25519 identity public key. */
  readonly eid: Uint8Array;
}

/** Parameters of {@link AuthApi.pairingReply} (pairing step 2). */
export interface PairingReplyParams {
  /** The pairing id the app chose, 32 bytes; the device stores the key under `EXTAID<pid>`. */
  pid: Uint8Array;
  /** The app's reply JWT, as delivered by the pairing relay, opaque to the client. */
  reply: string;
}

/** A stored pairing (pairing step 2). */
export interface PairingResult {
  /** Key id of the app's key in the repository; deleting it removes the pairing. */
  readonly kid: string;
  /** 32-byte confirmation code to compare with the app's display. */
  readonly code: Uint8Array;
}

/** The device's proof that it holds its identity private key. */
export interface IdentityProof {
  /** Fresh 32-byte nonce. */
  readonly nonce: Uint8Array;
  /** HMAC-SHA256 over `nonce`, keyed with X25519(device identity private key, the supplied `epk`). */
  readonly mac: Uint8Array;
  /** The device's X25519 identity public key. */
  readonly eid: Uint8Array;
}

function validate32(value: unknown, parameter: string): string {
  if (!(value instanceof Uint8Array) || value.length !== 32) {
    throw new HemValidationError(`Invalid ${parameter}: must be a Uint8Array of exactly 32 bytes`, { parameter });
  }
  return bytesToBase64(value);
}

/** Parameters of {@link AuthApi.requestApproval}. */
export interface ApprovalRequestParams {
  /** Key provided by the approval relay, base64 of 32 bytes. */
  epk: string;
  /** Scope to ask the paired apps to approve, at most 1023 characters. */
  scope: string;
  /** Context copied into the request, 1 to 64 characters. */
  ctx?: string | undefined;
  /** Note shown to the approver, 1 to 128 characters. */
  note?: string | undefined;
}

/** The device's authorization request, opaque to the client. */
export interface ApprovalRequest {
  /** Authorization request for the paired apps. */
  readonly authreq: string;
  /** The key the request was made for. */
  readonly epk: string;
}

/** Parameters of {@link AuthApi.redeemApproval}. */
export interface RedeemApprovalParams {
  /** The paired app's reply, as delivered by the approval relay. */
  authreply: string;
  /** The scope that was requested; the token is cached under it. */
  scope: string;
}

function checkLength(value: unknown, parameter: string, min: number, max: number): string {
  if (typeof value !== 'string' || value.length < min || value.length > max) {
    throw new HemValidationError(`Invalid ${parameter}: must be ${min} to ${max} characters`, { parameter });
  }
  return value;
}

/** `client.auth`: role, logout, the device calls of mobile approval, and mobile-app pairing. */
export interface AuthApi {
  /** The approval relay this client was configured with; `null` when approval is disabled. */
  readonly approvalRelay: ApprovalRelay | null;

  /**
   * The role the device granted, read from the `sub` claim of the most
   * recently issued token: user (`U`), master (`M`), or a paired app (any
   * other value, given as `id`). `undefined` before the first login. A
   * master session is refused by every key-management and crypto operation.
   *
   * @remarks Introduced in M1.
   */
  readonly role: Role | undefined;

  /**
   * Log in for `scope` now, or reuse its valid cached token, and report the
   * session: the scope, the role the device granted and the expiry — never
   * the token. Logins otherwise happen at the first operation that needs
   * them; this call lets a server confirm its credentials before it serves
   * traffic. In mobile login mode the token is obtained through approval.
   * Failures are those of the login itself: `HemUnauthenticatedError` for a
   * wrong passphrase, `HemUnsupportedError` for a client without
   * credentials.
   *
   * @remarks Token scope: none (obtains the token for `scope`). Introduced in M1.
   */
  login(scope: string, options?: CallOptions): Promise<SessionInfo>;

  /**
   * Discard the credential and every cached token. Afterwards every
   * authenticated call raises `HemUnauthenticatedError` without contacting
   * the device; public calls keep working. Create a new client to log in
   * again.
   *
   * @remarks Token scope: none (makes no request). Introduced in M1.
   */
  logout(): void;

  /**
   * Mobile approval, device step 1: ask the device for an authorization
   * request for `scope`, addressed to the paired apps. The result is opaque
   * and is handed to the approval relay. A 403 (device clock not set) runs
   * one check-in and repeats the request once, like a login.
   *
   * Device call: `POST /api/auth/ext/request`.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  requestApproval(params: ApprovalRequestParams, options?: CallOptions): Promise<ApprovalRequest>;

  /**
   * Mobile approval, device step 2: redeem a paired app's reply for a bearer
   * token. The token is cached under `scope` — the scope that was
   * requested — with the expiry from its `exp` claim, and is used by every
   * later call needing that scope; the result describes the session (scope,
   * role, expiry) and never holds the token. A 401 (reply invalid, expired or reused)
   * raises `HemUnauthenticatedError`; it is final, this call is never
   * retried through a login. A 406 (unknown pairing or undecryptable scope)
   * raises `HemOperationFailedError`.
   *
   * Device call: `POST /api/auth/ext/token`.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  redeemApproval(params: RedeemApprovalParams, options?: CallOptions): Promise<SessionInfo>;

  /**
   * Start a mobile approval of `scope`: obtain the relay's key, ask the
   * device for an authorization request (`ext/request`) and submit it to
   * the approval relay. If the broker refuses the request because the
   * device clock has drifted, one check-in runs and the sequence is
   * repeated once. Continue with {@link AuthApi.pollApproval} or
   * {@link AuthApi.waitForApproval}.
   *
   * @throws HemUnsupportedError when the client has no approval relay.
   * @remarks Token scope: none. Introduced in M1.
   */
  beginApproval(scope: string, details?: ApprovalDetails, options?: CallOptions): Promise<PendingApproval>;

  /**
   * Check once for the outcome of an approval. Approved: the reply is
   * redeemed (`ext/token`), the token cached under the requested scope and
   * the session (scope, role, expiry) returned — never the token. Rejected
   * raises `HemApprovalRejectedError` (nothing is
   * redeemed); expired raises `HemApprovalTimeoutError`.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  pollApproval(pending: PendingApproval, options?: CallOptions): Promise<{ status: 'pending' } | { status: 'approved'; session: SessionInfo }>;

  /**
   * Wait for the outcome of an approval: poll every 5 seconds (`intervalMs`)
   * for up to 60 seconds (`timeoutMs`), at least once. Approved: the token
   * is cached under the requested scope and the session (scope, role,
   * expiry) returned — never the token. Rejected raises
   * `HemApprovalRejectedError`; no answer in time, or an expired request,
   * raises `HemApprovalTimeoutError`. A network failure of one poll does not
   * end the wait; the signal does.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  waitForApproval(pending: PendingApproval, options?: WaitOptions): Promise<SessionInfo>;

  /**
   * {@link AuthApi.beginApproval} followed by {@link AuthApi.waitForApproval}.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  approve(scope: string, details?: ApprovalDetails, options?: WaitOptions): Promise<SessionInfo>;

  /**
   * Mobile-app pairing step 1: hand the device the app's ephemeral X25519
   * public key and get the pairing request the app must receive, plus the
   * device's identity key. The device demands the user role, so a client in
   * mobile login mode cannot pair and this call fails before any request.
   * Pairing a phone end to end, through the Encedo broker, is
   * {@link AuthApi.pair}.
   *
   * Device call: `POST /api/auth/ext/init`.
   *
   * @remarks Token scope: `auth:ext:pair`. Introduced in M3.
   */
  pairingRequest(epk: Uint8Array, options?: CallOptions): Promise<PairingRequest>;

  /**
   * Mobile-app pairing step 2: submit the app's reply; the device stores
   * the app's key and returns its key id and a confirmation code to compare
   * with the app's display. Up to 8 apps can be paired; a full table and an
   * app that is already paired both answer 406 and cannot be told apart.
   * Removing a pairing is a key delete of the returned key id. The device
   * demands the user role (see {@link AuthApi.pairingRequest}).
   *
   * Device call: `POST /api/auth/ext/validate`.
   *
   * @throws HemOperationFailedError (406) when the pairing table is full or the app is already paired.
   * @remarks Token scope: `auth:ext:pair`. Introduced in M3.
   */
  pairingReply(params: PairingReplyParams, options?: CallOptions): Promise<PairingResult>;

  /**
   * Proof that the device holds its identity private key: for an ephemeral
   * X25519 public key the device returns a fresh nonce, the HMAC-SHA256 of
   * that nonce keyed with the X25519 secret between its identity key and
   * the given key, and its identity key. The holder of the matching private
   * key checks it by computing X25519(private key, `eid`) and the HMAC over
   * `nonce`. The device demands the user role (see
   * {@link AuthApi.pairingRequest}).
   *
   * Device call: `POST /api/auth/ext/mac`.
   *
   * @remarks Token scope: `auth:ext:pair`. Introduced in M3.
   */
  identityProof(epk: Uint8Array, options?: CallOptions): Promise<IdentityProof>;

  /**
   * Start pairing a mobile app through the client's pairing relay: read
   * the device's identity and owner details, obtain the relay key bound to
   * this device, ask the device for its pairing request
   * ({@link AuthApi.pairingRequest}) and register it with the relay. The
   * result holds what the phone must be shown — `payload` as a QR code —
   * and nothing waits yet; continue with {@link AuthApi.waitForPairing}.
   * The device demands the user role, so a mobile-mode client cannot pair.
   *
   * Device calls: `GET /api/system/config` (read with this scope; the
   * reference lists it among the accepted ones) and `POST /api/auth/ext/init`.
   *
   * @throws HemUnsupportedError when the client has no pairing relay.
   * @remarks Token scope: `auth:ext:pair`. Introduced in M3.
   */
  beginPairing(options?: CallOptions): Promise<PendingPairing>;

  /**
   * Wait for the app to answer a pairing begun with
   * {@link AuthApi.beginPairing}: check the relay at the interval until it
   * reports the app's reply, submit the reply to the device
   * ({@link AuthApi.pairingReply}) and tell the relay the pairing is
   * stored. Resolves with the stored key id and the confirmation code to
   * compare with the app's display. If the relay's final step fails after
   * the device stored the key, the error names that key id, so the key can
   * be deleted to undo the pairing. A relay or transport failure of one
   * check does not end the wait; the time limit raises
   * `HemApprovalTimeoutError` and the signal `HemAbortError`.
   *
   * Device call: `POST /api/auth/ext/validate`.
   *
   * @remarks Token scope: `auth:ext:pair`. Introduced in M3.
   */
  waitForPairing(pending: PendingPairing, options?: PairingWaitOptions): Promise<PairingOutcome>;

  /**
   * Pair a mobile app in one call: {@link AuthApi.beginPairing}, then
   * `onReady` with what the phone must be shown, then
   * {@link AuthApi.waitForPairing}.
   *
   * @remarks Token scope: `auth:ext:pair`. Introduced in M3.
   */
  pair(options?: PairOptions): Promise<PairingOutcome>;
}

/** @internal Implementation of {@link AuthApi}. */
export class AuthApiImpl implements AuthApi {
  readonly #session: Session;
  readonly #context: BindingContext;
  /** The authenticated binding context, for the pairing calls. */
  readonly #authenticated: BindingContext;
  readonly #mobileMode: boolean;
  readonly #recovery: ClockRecovery;
  readonly #relay: ApprovalRelay | null;
  /** @internal The approval engine, also used by mobile login mode. */
  readonly engine: ApprovalEngine;
  readonly #pairing: PairingEngine;

  /** @internal */
  constructor(
    session: Session,
    publicContext: BindingContext,
    authenticated: BindingContext,
    mobileMode: boolean,
    recovery: ClockRecovery,
    relay: ApprovalRelay | null,
    pairingRelay: PairingRelay | null,
    now: Clock,
  ) {
    this.#session = session;
    this.#context = publicContext;
    this.#authenticated = authenticated;
    this.#mobileMode = mobileMode;
    this.#recovery = recovery;
    this.#relay = relay;
    this.#pairing = new PairingEngine(pairingRelay, {
      identity: (options) => this.#pairingIdentity(options),
      request: (epk, options) => this.pairingRequest(epk, options),
      reply: (params, options) => this.pairingReply(params, options),
    });
    this.engine = new ApprovalEngine(
      relay,
      {
        request: (params, options) => this.requestApproval(params, options),
        redeem: (authreply, options) => redeemReply(this.#context, authreply, options),
      },
      recovery,
      now,
    );
  }

  get approvalRelay(): ApprovalRelay | null {
    return this.#relay;
  }

  // implements: REQ-AUTH-010
  get role(): Role | undefined {
    return this.#session.role;
  }

  // implements: REQ-AUTH-027
  login(scope: string, options?: CallOptions): Promise<SessionInfo> {
    return this.#session.login(checkLength(scope, 'scope', 1, 1023), options);
  }

  logout(): void {
    this.#session.logout();
  }

  // implements: REQ-AUTH-014
  async requestApproval(params: ApprovalRequestParams, options: CallOptions = {}): Promise<ApprovalRequest> {
    let epkBytes: Uint8Array | undefined;
    try {
      epkBytes = base64ToBytes(String(params?.epk));
    } catch {
      epkBytes = undefined;
    }
    if (typeof params?.epk !== 'string' || epkBytes?.length !== 32) {
      throw new HemValidationError('Invalid epk: must be base64 of 32 bytes', { parameter: 'epk' });
    }
    const body: Record<string, unknown> = { epk: params.epk, scope: checkLength(params.scope, 'scope', 1, 1023) };
    if (params.ctx !== undefined) body['ctx'] = checkLength(params.ctx, 'ctx', 1, 64);
    if (params.note !== undefined) body['note'] = checkLength(params.note, 'note', 1, 128);
    const spec = AUTH_EXT_REQUEST;
    const r = await this.#recovery.once(
      () => invoke(this.#context, spec, { body }, options),
      (error) => error instanceof HemForbiddenError && error.status === 403,
      options,
    );
    return { authreq: readString(spec, r, 'authreq'), epk: readString(spec, r, 'epk') };
  }

  // implements: REQ-AUTH-015
  async redeemApproval(params: RedeemApprovalParams, options?: CallOptions): Promise<SessionInfo> {
    const authreply = checkLength(params?.authreply, 'authreply', 1, Number.MAX_SAFE_INTEGER);
    const scope = checkLength(params.scope, 'scope', 1, 1023);
    const token = await redeemReply(this.#context, authreply, options);
    // Without an exp claim the token is kept until the device rejects it (the 401 retry handles that).
    return this.#session.store(scope, { token, requestedExp: Number.POSITIVE_INFINITY });
  }

  // implements: REQ-AUTH-018
  beginApproval(scope: string, details?: ApprovalDetails, options?: CallOptions): Promise<PendingApproval> {
    return this.engine.begin(scope, details, options);
  }

  async pollApproval(pending: PendingApproval, options?: CallOptions): Promise<{ status: 'pending' } | { status: 'approved'; session: SessionInfo }> {
    const result = await this.engine.poll(pending, options);
    if (result.status !== 'approved') return result;
    return { status: 'approved', session: this.#session.store(pending.scope, { token: result.token, requestedExp: Number.POSITIVE_INFINITY }) };
  }

  // implements: REQ-AUTH-018
  async waitForApproval(pending: PendingApproval, options?: WaitOptions): Promise<SessionInfo> {
    const token = await this.engine.wait(pending, options);
    return this.#session.store(pending.scope, { token, requestedExp: Number.POSITIVE_INFINITY });
  }

  async approve(scope: string, details?: ApprovalDetails, options?: WaitOptions): Promise<SessionInfo> {
    const pending = await this.beginApproval(scope, details, { signal: options?.signal });
    return this.waitForApproval(pending, options);
  }

  /** The device demands the user role for pairing: a mobile-mode client would only send a push that cannot succeed. */
  // implements: REQ-AUTH-023
  #pairingContext(spec: OperationSpec): BindingContext {
    if (this.#mobileMode) {
      throw new HemUnsupportedError(`${spec.name}: pairing needs a passphrase login — the device demands the user role, which a mobile approval cannot grant`, {
        operation: spec.name,
      });
    }
    return this.#authenticated;
  }

  // implements: REQ-AUTH-023
  async pairingRequest(epk: Uint8Array, options?: CallOptions): Promise<PairingRequest> {
    const spec = AUTH_EXT_INIT;
    const body = { epk: validate32(epk, 'epk') };
    const r = await invoke(this.#pairingContext(spec), spec, { body }, options);
    return { request: readString(spec, r, 'request'), eid: readBase64(spec, r, 'eid') };
  }

  // implements: REQ-AUTH-024
  async pairingReply(params: PairingReplyParams, options?: CallOptions): Promise<PairingResult> {
    const spec = AUTH_EXT_VALIDATE;
    const pid = validate32(params?.pid, 'pid');
    const reply = checkLength(params.reply, 'reply', 1, Number.MAX_SAFE_INTEGER);
    const context = this.#pairingContext(spec);
    let r;
    try {
      r = await invoke(context, spec, { body: { pid, reply } }, options);
    } catch (error) {
      if (error instanceof HemOperationFailedError && error.status === 406) {
        throw copyError(error, {}, `${spec.name}: HTTP 406 — the device did not store the app's key: its pairing table is full (8 apps), or this app is already paired`);
      }
      throw error;
    }
    return { kid: readKid(spec, r), code: readBase64(spec, r, 'code') };
  }

  /**
   * The device identity and owner details a pairing needs, read with the
   * pairing scope so one token serves the whole operation: the reference
   * lists `auth:ext:pair` among the scopes the configuration read accepts.
   */
  async #pairingIdentity(options: CallOptions): Promise<{ eid: string; user: string; email: string; hostname: string }> {
    const spec: OperationSpec = { ...SYSTEM_CONFIG, name: 'auth.beginPairing', scope: 'auth:ext:pair', required: ['eid', 'user', 'email', 'hostname'] };
    const r = await invoke(this.#pairingContext(spec), spec, {}, options);
    return { eid: readString(spec, r, 'eid'), user: readString(spec, r, 'user'), email: readString(spec, r, 'email'), hostname: readString(spec, r, 'hostname') };
  }

  // implements: REQ-AUTH-026
  beginPairing(options?: CallOptions): Promise<PendingPairing> {
    return this.#pairing.begin(options);
  }

  // implements: REQ-AUTH-026
  waitForPairing(pending: PendingPairing, options?: PairingWaitOptions): Promise<PairingOutcome> {
    return this.#pairing.wait(pending, options);
  }

  // implements: REQ-AUTH-026
  async pair(options: PairOptions = {}): Promise<PairingOutcome> {
    const pending = await this.beginPairing({ signal: options.signal });
    options.onReady?.(pending);
    return this.waitForPairing(pending, options);
  }

  // implements: REQ-AUTH-025
  async identityProof(epk: Uint8Array, options?: CallOptions): Promise<IdentityProof> {
    const spec = AUTH_EXT_MAC;
    const body = { epk: validate32(epk, 'epk') };
    const r = await invoke(this.#pairingContext(spec), spec, { body }, options);
    return { nonce: readBase64(spec, r, 'nonce'), mac: readBase64(spec, r, 'mac'), eid: readBase64(spec, r, 'eid') };
  }
}
