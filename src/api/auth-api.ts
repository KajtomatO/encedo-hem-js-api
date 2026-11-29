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
import { validateBase64, validateText } from '../codec/validate.js';
import { HemForbiddenError, HemOperationFailedError, HemProtocolError, HemUnsupportedError, HemValidationError, copyError } from '../errors.js';
import type { CallOptions } from '../transport/transport.js';
import { AUTH_EXT_INIT, AUTH_EXT_MAC, AUTH_EXT_REQUEST, AUTH_EXT_VALIDATE, AUTH_INIT, AUTH_INIT_CHALLENGE, AUTH_USERKEY_ROTATE, redeemReply } from './auth.js';
import { buildInitProof, deriveLoginKey } from '../auth/ejwt.js';
import { hmacSha256, x25519 } from '../crypto/webcrypto.js';
import { type BindingContext, type OperationSpec, invoke, optional, readBase64, readBoolean, readInteger, readString } from './core.js';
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

/** The provisioning challenge of a factory-fresh device (`GET /api/auth/init`). */
export interface InitChallenge {
  /** Device identity public key, base64 text; also the PBKDF2 salt of both passphrases. */
  readonly eid: string;
  /** Per-boot session public key, base64 text of 32 bytes. */
  readonly spk: string;
  /** Single-use nonce. */
  readonly jti: string;
  /** Submission deadline, device time, Unix seconds. */
  readonly exp: number;
  /** Hardware attestation token. */
  readonly genuine: string;
}

/** Mass-storage settings of a provisioning; all four are required together on such hardware (OAS 9619-9640). */
export interface ProvisionStorageConfig {
  /** Device address in CIDR form, for example `192.168.7.1/24`. */
  ip: string;
  /** Storage mode (`storage_mode`). */
  storageMode: number;
  /** Disk 0 size in sectors (`storage_disk0size`). */
  storageDisk0Size: number;
  /** DNS daemon option (`dnsd`). */
  dnsd: boolean;
}

/** The initial configuration of a provisioning; the two public keys are added by the library. */
export interface ProvisionConfig {
  /** Owner's user label, 1 to 32 characters. */
  user: string;
  /** Owner's e-mail address. */
  email: string;
  /** Hostname; not changeable afterwards. */
  hostname: string;
  /** Browser origin allow-list (`origin`), for example `*`. */
  origin: string;
  /** Trusted-time option (`trusted_ts`). */
  trustedTime: boolean;
  /** Trusted-backend option (`trusted_backend`). */
  trustedBackend: boolean;
  /** Whether key search is allowed (`allow_keysearch`). */
  allowKeysearch: boolean;
  /** Context number, 0 or more (`ctx`); optional. */
  ctx?: number | undefined;
  /** Generate a TLS key and CSR during provisioning (`gen_csr`); optional. */
  generateCsr?: boolean | undefined;
  /** Mass-storage hardware only: its four settings, given together. */
  storage?: ProvisionStorageConfig | undefined;
}

/** Parameters of {@link AuthApi.provision}. */
export interface ProvisionParams {
  /** The passphrase the user role will log in with. */
  userPassphrase: string;
  /** The passphrase the master role will log in with; it also signs the provisioning. */
  masterPassphrase: string;
  /** The initial configuration. */
  config: ProvisionConfig;
}

/** Result of {@link AuthApi.provision}; the issued token is cached, never returned. */
export interface ProvisionResult {
  /** Device instance UUID for remote management. */
  readonly instanceid: string;
  /** Present (`true`) when network or storage settings need a reboot. */
  readonly rebootRequired?: boolean;
  /** PEM certificate signing request, when `generateCsr` was set and generation succeeded. */
  readonly csr?: string;
  /** Hardware attestation token, when present. */
  readonly genuine?: string;
}

function invalidParam(parameter: string, problem: string): never {
  throw new HemValidationError(`Invalid ${parameter}: ${problem}`, { parameter });
}

function requireText(value: unknown, parameter: string, max = Number.MAX_SAFE_INTEGER): string {
  if (typeof value !== 'string' || value === '' || value.length > max) {
    invalidParam(parameter, max === Number.MAX_SAFE_INTEGER ? 'must be a non-empty string' : `must be 1 to ${max} characters long`);
  }
  return value as string;
}

function requireFlag(value: unknown, parameter: string): boolean {
  if (typeof value !== 'boolean') invalidParam(parameter, 'must be a boolean');
  return value as boolean;
}

function requireCount(value: unknown, parameter: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) invalidParam(parameter, 'must be a whole number of 0 or more');
  return value as number;
}

/** The `cfg` claim of a provisioning, without the keys: every required field checked, wire names. */
// implements: REQ-AUTH-022
function provisionConfig(config: unknown): Record<string, unknown> {
  if (typeof config !== 'object' || config === null) invalidParam('config', 'must be the initial configuration object');
  const c = config as ProvisionConfig;
  const cfg: Record<string, unknown> = {
    user: requireText(c.user, 'config.user', 32),
    hostname: requireText(c.hostname, 'config.hostname'),
    origin: requireText(c.origin, 'config.origin'),
    trusted_ts: requireFlag(c.trustedTime, 'config.trustedTime'),
    trusted_backend: requireFlag(c.trustedBackend, 'config.trustedBackend'),
    allow_keysearch: requireFlag(c.allowKeysearch, 'config.allowKeysearch'),
    email: requireText(c.email, 'config.email'),
  };
  if (c.storage !== undefined) {
    if (typeof c.storage !== 'object' || c.storage === null) invalidParam('config.storage', 'must hold ip, storageMode, storageDisk0Size and dnsd');
    cfg['ip'] = requireText(c.storage.ip, 'config.storage.ip');
    cfg['storage_mode'] = requireCount(c.storage.storageMode, 'config.storage.storageMode');
    cfg['storage_disk0size'] = requireCount(c.storage.storageDisk0Size, 'config.storage.storageDisk0Size');
    cfg['dnsd'] = requireFlag(c.storage.dnsd, 'config.storage.dnsd');
  }
  if (c.ctx !== undefined) cfg['ctx'] = requireCount(c.ctx, 'config.ctx');
  if (c.generateCsr !== undefined) cfg['gen_csr'] = requireFlag(c.generateCsr, 'config.generateCsr');
  return cfg;
}

function validate32(value: unknown, parameter: string): string {
  if (!(value instanceof Uint8Array) || value.length !== 32) {
    throw new HemValidationError(`Invalid ${parameter}: must be a Uint8Array of exactly 32 bytes`, { parameter });
  }
  return bytesToBase64(value);
}

/** Largest approval-request context, in bytes of UTF-8 (OAS 1318-1323, 9855-9863). */
const MAX_REQUEST_CTX_BYTES = 64;
/** Largest approval note, in bytes of UTF-8 (OAS 1324-1326, 9864-9872). */
const MAX_REQUEST_NOTE_BYTES = 128;

/** Parameters of {@link AuthApi.requestApproval}. */
export interface ApprovalRequestParams {
  /** Key provided by the approval relay: canonical padded standard base64 of 32 bytes (forwarded as given, so a URL-safe or unpadded form is refused). */
  epk: string;
  /** Scope to ask the paired apps to approve, at most 1023 characters. */
  scope: string;
  /** Context copied into the request, 1 to 64 bytes as UTF-8. */
  ctx?: string | undefined;
  /** Note shown to the approver, 1 to 128 bytes as UTF-8. */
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

/** `client.auth`: role, login, logout, passphrase change, the device calls of mobile approval, provisioning, and mobile-app pairing. */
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
   * The provisioning challenge of a factory-fresh device: the same material
   * as a login challenge plus the hardware attestation token. Exists only
   * while the device is uninitialised. No check-in is run here: a 403 means
   * the device clock is not set and a check-in is needed first
   * ({@link SystemApi.checkin}).
   *
   * Device call: `GET /api/auth/init`.
   *
   * @throws HemOperationFailedError (406) when the device is already initialised.
   * @throws HemForbiddenError (403) when the device clock is not set.
   * @remarks Token scope: none. Introduced in M3.
   */
  initChallenge(options?: CallOptions): Promise<InitChallenge>;

  /**
   * Provision a factory-fresh device in one dedicated call: fetch the
   * provisioning challenge, derive the user and master key pairs from the
   * two passphrases with the login derivation (PBKDF2-HMAC-SHA256, salted
   * with the challenge `eid`), put their public keys into the configuration
   * and submit it as a JWT signed with the master key, the way Encedo
   * Manager provisions and the C client confirmed on a device. One-shot:
   * the passphrases given here are the only ones that will ever log in; the
   * call is never repeated automatically. The issued `system:config` token
   * is cached in the session (never returned). Works over plain HTTP, which
   * a fresh device without TLS material needs. Construct the client with
   * the user passphrase to go on working with the device afterwards.
   *
   * Device calls: `GET /api/auth/init`, `POST /api/auth/init`.
   *
   * @throws HemValidationError when a required configuration field is missing; nothing is sent.
   * @throws HemOperationFailedError (406) when the device is already initialised.
   * @throws HemForbiddenError (403) when the device clock is not set.
   * @remarks Token scope: none. Introduced in M3.
   */
  provision(params: ProvisionParams, options?: CallOptions): Promise<ProvisionResult>;

  /**
   * Change the user passphrase: rotate the device's user key to the one
   * derived from `newPassphrase`. The configuration is read for the
   * device's identity key, session key and nonce; the new key is derived as
   * for login (PBKDF2-HMAC-SHA256, salted with the identity key); the proof
   * is HMAC-SHA256 over the nonce keyed with X25519(new private key, session
   * key); `userkey`, `userkey_hmac` and `userkey_nonce` go together in one
   * configuration write — the way Encedo Manager changes the passphrase.
   * After success this client's credential is the new key and every cached
   * token is dropped; the next call logs in with it. Only a passphrase
   * client can do this; the device demands the user role.
   *
   * Device calls: `GET /api/system/config`, `POST /api/system/config`.
   *
   * @throws HemOperationFailedError (406) when the device refused the rotation (wrong role).
   * @remarks Token scope: `system:config`. Introduced in M3.
   */
  changePassphrase(newPassphrase: string, options?: CallOptions): Promise<void>;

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
  readonly #now: Clock;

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
    this.#now = now;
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
    // implements: REQ-API-018 — the relay's key is forwarded as given, so it must already be strict base64 (OAS 362-366, 9848-9852).
    const epk = validateBase64(params?.epk, 'epk', { bytes: 32 });
    const body: Record<string, unknown> = { epk, scope: checkLength(params.scope, 'scope', 1, 1023) };
    // implements: REQ-API-020 — ctx and note are limited in UTF-8 bytes (OAS 1318-1326).
    if (params.ctx !== undefined) body['ctx'] = validateText(params.ctx, 'ctx', { min: 1, max: MAX_REQUEST_CTX_BYTES });
    if (params.note !== undefined) body['note'] = validateText(params.note, 'note', { min: 1, max: MAX_REQUEST_NOTE_BYTES });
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

  // implements: REQ-AUTH-021
  async initChallenge(options?: CallOptions): Promise<InitChallenge> {
    const spec = AUTH_INIT_CHALLENGE;
    let r;
    try {
      r = await invoke(this.#context, spec, {}, options);
    } catch (error) {
      if (error instanceof HemForbiddenError && error.status === 403) {
        throw copyError(error, {}, `${spec.name}: HTTP 403 — the device clock is not set; run a check-in (system.checkin) first`);
      }
      throw error;
    }
    const challenge = {
      eid: readString(spec, r, 'eid'),
      spk: readString(spec, r, 'spk'),
      jti: readString(spec, r, 'jti'),
      exp: readInteger(spec, r, 'exp'),
      genuine: readString(spec, r, 'genuine'),
    };
    let spk: Uint8Array | undefined;
    try {
      spk = base64ToBytes(challenge.spk);
    } catch {
      spk = undefined;
    }
    if (spk?.length !== 32) throw new HemProtocolError(`${spec.name}: response field "spk" is not a 32-byte key`, { operation: spec.name });
    return challenge;
  }

  // implements: REQ-AUTH-022, REQ-API-012 — the one dedicated call that provisions.
  async provision(params: ProvisionParams, options?: CallOptions): Promise<ProvisionResult> {
    const userPassphrase = requireText(params?.userPassphrase, 'userPassphrase');
    const masterPassphrase = requireText(params.masterPassphrase, 'masterPassphrase');
    const cfg = provisionConfig(params.config);
    const challenge = await this.initChallenge(options);
    const [userKey, masterKey] = await Promise.all([deriveLoginKey(userPassphrase, challenge.eid), deriveLoginKey(masterPassphrase, challenge.eid)]);
    const init = await buildInitProof(masterKey, {
      jti: challenge.jti,
      spk: challenge.spk,
      exp: challenge.exp,
      iat: Math.floor(this.#now() / 1000),
      cfg: { ...cfg, masterkey: bytesToBase64(masterKey.publicKey), userkey: bytesToBase64(userKey.publicKey) },
    });
    const spec = AUTH_INIT;
    const r = await invoke(this.#context, spec, { body: { init } }, options);
    const token = readString(spec, r, 'token');
    const result: ProvisionResult = { instanceid: readString(spec, r, 'instanceid') };
    const rebootRequired = optional(readBoolean, spec, r, 'reboot_required');
    const csr = optional(readString, spec, r, 'csr');
    const genuine = optional(readString, spec, r, 'genuine');
    // The reference: a system:config bearer with an 8-hour lifetime; its exp claim decides when it is renewed.
    this.#session.store('system:config', { token, requestedExp: Math.floor(this.#now() / 1000) + 8 * 3600 });
    return {
      ...result,
      ...(rebootRequired === undefined ? {} : { rebootRequired }),
      ...(csr === undefined ? {} : { csr }),
      ...(genuine === undefined ? {} : { genuine }),
    };
  }

  // implements: REQ-SYS-013
  async changePassphrase(newPassphrase: string, options?: CallOptions): Promise<void> {
    const passphrase = requireText(newPassphrase, 'newPassphrase');
    const spec = AUTH_USERKEY_ROTATE;
    if (this.#mobileMode) {
      throw new HemUnsupportedError(`${spec.name}: only a passphrase client can change the passphrase — the device demands the user role`, { operation: spec.name });
    }
    const read: OperationSpec = { ...SYSTEM_CONFIG, name: spec.name, required: ['eid', 'spk', 'nonce'] };
    const config = await invoke(this.#authenticated, read, {}, options);
    const eid = readString(read, config, 'eid');
    const spk = readBase64(read, config, 'spk');
    const nonce = readString(read, config, 'nonce');
    if (spk.length !== 32) throw new HemProtocolError(`${spec.name}: response field "spk" is not a 32-byte key`, { operation: spec.name });
    const key = await deriveLoginKey(passphrase, eid);
    const secret = await x25519(key.privateKey, spk);
    let mac: Uint8Array;
    try {
      mac = await hmacSha256(secret, readBase64(read, config, 'nonce'));
    } finally {
      secret.fill(0);
    }
    const body = { userkey: bytesToBase64(key.publicKey), userkey_hmac: bytesToBase64(mac), userkey_nonce: nonce };
    await invoke(this.#authenticated, spec, { body }, options);
    this.#session.replaceCredential(key);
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
