/**
 * `client.auth`: the session as seen by the caller, the device calls of
 * mobile approval (M1) and of mobile-app pairing (M3).
 *
 * @packageDocumentation
 */
import { ApprovalEngine, type ApprovalDetails, type PendingApproval, type WaitOptions, checkApprovalDetails } from '../auth/approval.js';
import { type PairOptions, type PairingOutcome, type PairingWaitOptions, type PendingPairing, PairingEngine } from '../auth/pairing.js';
import type { PairingRelay } from '../relay/pairing.js';
import { DEVICE_POLICY_NAMES, type DevicePolicyName, STORAGE_MODES, type StorageMode, SYSTEM_CONFIG } from './system.js';
import type { Clock } from '../auth/login.js';
import type { ClockRecovery } from '../auth/recovery.js';
import type { ApprovalRelay } from '../relay/approval.js';
import type { Role, Session, SessionInfo } from '../auth/session.js';
import { type Scope, asRequested, checkScope, describeScope, scopeClaim } from '../auth/scope.js';
import { base64ToBytes, bytesToBase64 } from '../codec/base64.js';
import { validateBase64, validateText } from '../codec/validate.js';
import { HemBadRequestError, HemDeviceError, HemDeviceStateError, HemError, HemForbiddenError, HemOperationFailedError, HemProtocolError, HemUnauthenticatedError, HemUnsupportedError, HemValidationError, copyError } from '../errors.js';
import { type CallOptions, validateRequestId } from '../transport/transport.js';
import {
  AUTH_EXT_INIT,
  AUTH_EXT_MAC,
  AUTH_EXT_REQUEST,
  AUTH_EXT_VALIDATE,
  AUTH_INIT,
  AUTH_INIT_CHALLENGE,
  AUTH_USERKEY_ROTATE,
  EXT_STATE_CONFLICT,
  explainStatus,
  redeemReply,
} from './auth.js';
import { type LoginKey, buildInitProof, buildUserKeyProof, deriveLoginKey } from '../auth/ejwt.js';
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
  /** The pairing id from the relay, 32 bytes; the device stores the app's key with the description `EXTAID` followed by these bytes. */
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
  /** Single-use nonce, accepted once by the provisioning within 120 s. */
  readonly jti: string;
  /** Submission deadline, device time, Unix seconds. */
  readonly exp: number;
  /**
   * Hardware genuineness token, passed on unchanged. A PPA always sends it,
   * as an empty string when its secure element fails; an EPA sends it only
   * when it holds a bootstrap attestation key (OAS 869-875, 9423-9428).
   * Absent when the device did not send it.
   */
  readonly genuine?: string;
}

// The storage modes (`STORAGE_MODES`, `StorageMode`) are defined with the configuration write in system.ts.
export { STORAGE_MODES, type StorageMode } from './system.js';

/**
 * Mass-storage settings of a provisioning (PPA): required there, all four
 * together, and ignored by an EPA (OAS 931-932, 9619-9643).
 */
export interface ProvisionStorageConfig {
  /** Device address `a.b.c.d` or `a.b.c.d/prefix` (prefix 0..32, default 24), for example `192.168.7.1/24`. */
  ip: string;
  /** Storage mode (`storage_mode`), one of {@link STORAGE_MODES}. */
  storageMode: StorageMode;
  /** Plain Disk0 size in sectors, 0 or more (`storage_disk0size`); above the card size the device uses the card size less 65 536 sectors. */
  storageDisk0Size: number;
  /** DNS daemon option (`dnsd`). */
  dnsd: boolean;
}

/**
 * The initial configuration of a provisioning; the two public keys are added
 * by the library. The text limits are bytes of UTF-8, checked before any
 * request: the device would cut a longer value silently (OAS 9572-9605).
 *
 * The self-test mode (`cc_mode`) is not offered: the library never sends
 * it, so the device keeps CC mode and runs every self-test (OAS 9649-9657).
 */
export interface ProvisionConfig {
  /** Owner's user label, 1 to 63 bytes as UTF-8; the login challenge returns it as `lbl`. */
  user: string;
  /** Owner's e-mail address, 1 to 63 bytes as UTF-8; also the CSR subject e-mail. */
  email: string;
  /** Hostname, 1 to 55 bytes as UTF-8; not changeable afterwards. */
  hostname: string;
  /** Browser origin allow-list (`origin`), space separated, 1 to 127 bytes as UTF-8, for example `*`. */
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
  /**
   * The device policy (`policy`), set here once and read-only afterwards
   * (OAS 380-384, 9658-9664). Each name is sent once, in the order of
   * {@link DEVICE_POLICY_NAMES}, whatever the order or repetitions given;
   * absent or empty sends nothing, which leaves every policy off.
   */
  policy?: readonly DevicePolicyName[] | undefined;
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

/** Result of {@link AuthApi.provision}; an issued token is cached, never returned. */
export interface ProvisionResult {
  /** Device instance UUID for remote management. */
  readonly instanceid: string;
  /**
   * Whether the device issued a `system:config` token (now cached). It is
   * `false` when the device could not build one (OAS 9686-9692): the device
   * is provisioned all the same, and a login is needed for the next call.
   */
  readonly tokenIssued: boolean;
  /** Present (`true`) when network or storage settings need a reboot. */
  readonly rebootRequired?: boolean;
  /** DER PKCS#10 certificate signing request, when `generateCsr` was set and generation succeeded (OAS 9693-9697). */
  readonly csr?: Uint8Array;
  /** Hardware genuineness token, when present. */
  readonly genuine?: string;
}

function invalidParam(parameter: string, problem: string): never {
  throw new HemValidationError(`Invalid ${parameter}: ${problem}`, { parameter });
}

function requireText(value: unknown, parameter: string): string {
  if (typeof value !== 'string' || value === '') invalidParam(parameter, 'must be a non-empty string');
  return value as string;
}

function requireFlag(value: unknown, parameter: string): boolean {
  if (typeof value !== 'boolean') invalidParam(parameter, 'must be a boolean');
  return value as boolean;
}

function requireCount(value: unknown, parameter: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) invalidParam(parameter, 'must be a whole number of 0 or more');
  return value as number;
}

/** PPA `ip`: the pattern of OAS 9619-9625 with every octet 0..255 and a prefix 0..32 (400 otherwise). */
const IPV4_CIDR = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/;

function requireIpv4(value: unknown, parameter: string): string {
  const match = typeof value === 'string' ? IPV4_CIDR.exec(value) : null;
  const octetsValid = match !== null && match.slice(1, 5).every((octet) => Number(octet) <= 255);
  const prefixValid = match !== null && (match[5] === undefined || Number(match[5]) <= 32);
  if (!octetsValid || !prefixValid) invalidParam(parameter, 'must be an IPv4 address a.b.c.d, optionally with a prefix /0 to /32');
  return value as string;
}

/** Largest provisioning `user`, in bytes of UTF-8 (OAS 9576-9580). */
const MAX_PROVISION_USER_BYTES = 63;
/** Largest provisioning `email`, in bytes of UTF-8 (OAS 9581-9585). */
const MAX_PROVISION_EMAIL_BYTES = 63;
/** Largest provisioning `hostname`, in bytes of UTF-8 (OAS 9596-9600). */
const MAX_PROVISION_HOSTNAME_BYTES = 55;
/** Largest provisioning `origin`, in bytes of UTF-8 (OAS 9601-9605). */
const MAX_PROVISION_ORIGIN_BYTES = 127;

/** The policy names, each once, in the order of {@link DEVICE_POLICY_NAMES}; `undefined` for none. */
// implements: REQ-AUTH-031
function provisionPolicy(value: unknown): DevicePolicyName[] | undefined {
  if (value === undefined) return undefined;
  const known: readonly string[] = DEVICE_POLICY_NAMES;
  if (!Array.isArray(value)) invalidParam('config.policy', `must be a list of the names ${DEVICE_POLICY_NAMES.join(', ')}`);
  for (const name of value as unknown[]) {
    if (typeof name !== 'string' || !known.includes(name)) invalidParam('config.policy', `must contain only the names ${DEVICE_POLICY_NAMES.join(', ')}`);
  }
  const chosen = DEVICE_POLICY_NAMES.filter((name) => (value as unknown[]).includes(name));
  return chosen.length === 0 ? undefined : chosen;
}

/**
 * The `cfg` claim of a provisioning, without the keys: every field checked
 * against OAS 9565-9669, wire names. `cc_mode` is never part of it
 * (REQ-AUTH-022).
 */
// implements: REQ-AUTH-022, REQ-API-020
function provisionConfig(config: unknown): Record<string, unknown> {
  if (typeof config !== 'object' || config === null) invalidParam('config', 'must be the initial configuration object');
  const c = config as ProvisionConfig;
  const cfg: Record<string, unknown> = {
    user: validateText(c.user, 'config.user', { min: 1, max: MAX_PROVISION_USER_BYTES }),
    hostname: validateText(c.hostname, 'config.hostname', { min: 1, max: MAX_PROVISION_HOSTNAME_BYTES }),
    origin: validateText(c.origin, 'config.origin', { min: 1, max: MAX_PROVISION_ORIGIN_BYTES }),
    trusted_ts: requireFlag(c.trustedTime, 'config.trustedTime'),
    trusted_backend: requireFlag(c.trustedBackend, 'config.trustedBackend'),
    allow_keysearch: requireFlag(c.allowKeysearch, 'config.allowKeysearch'),
    email: validateText(c.email, 'config.email', { min: 1, max: MAX_PROVISION_EMAIL_BYTES }),
  };
  if (c.storage !== undefined) {
    if (typeof c.storage !== 'object' || c.storage === null) invalidParam('config.storage', 'must hold ip, storageMode, storageDisk0Size and dnsd');
    cfg['ip'] = requireIpv4(c.storage.ip, 'config.storage.ip');
    const modes: readonly number[] = STORAGE_MODES;
    if (!modes.includes(c.storage.storageMode)) invalidParam('config.storage.storageMode', `must be one of ${STORAGE_MODES.join(', ')}`);
    cfg['storage_mode'] = c.storage.storageMode;
    cfg['storage_disk0size'] = requireCount(c.storage.storageDisk0Size, 'config.storage.storageDisk0Size');
    cfg['dnsd'] = requireFlag(c.storage.dnsd, 'config.storage.dnsd');
  }
  if (c.ctx !== undefined) cfg['ctx'] = requireCount(c.ctx, 'config.ctx');
  if (c.generateCsr !== undefined) cfg['gen_csr'] = requireFlag(c.generateCsr, 'config.generateCsr');
  const policy = provisionPolicy(c.policy);
  if (policy !== undefined) cfg['policy'] = policy;
  return cfg;
}

/** The message of a provisioning 409 (OAS 908-911, 1038-1040). */
const INIT_STATE_CONFLICT = 'the device is already initialised, busy or in a self-test failure state';

/**
 * The provisioning statuses with their 1.3.1 meanings (OAS 903-911,
 * 1028-1054): 403 clock not set, 409 already initialised / busy / self-test
 * failure state, 406 configuration not written (still uninitialised), 500
 * possibly initialised. The class stays the status class.
 */
// implements: REQ-AUTH-021, REQ-AUTH-022
function initError(operation: string, error: unknown): unknown {
  if (!(error instanceof HemError)) return error;
  if (error instanceof HemForbiddenError && error.status === 403) {
    return copyError(error, {}, `${operation}: HTTP 403 — the device clock is not set; run a check-in (system.checkin) first`);
  }
  if (error instanceof HemDeviceStateError && error.status === 409) {
    return copyError(error, {}, `${operation}: HTTP 409 — ${INIT_STATE_CONFLICT}`);
  }
  if (error instanceof HemOperationFailedError && error.status === 406) {
    return copyError(error, {}, `${operation}: HTTP 406 — the device could not write the configuration; it is still uninitialised, and provisioning can be tried again (with a new challenge)`);
  }
  if (error instanceof HemDeviceError && error.status === 500 && operation === AUTH_INIT.name) {
    return copyError(error, {}, `${operation}: HTTP 500 — the device may already be initialised (the configuration can be stored before this error); check system.status() before trying again`);
  }
  return error;
}

/**
 * The meaning of a refused user-key change (OAS 2232-2263, 10605-10639). The
 * class stays the status class; the body (`{"updated":false}`) is kept. No
 * request is re-sent with its nonce: the nonce of the attempt is spent, so a
 * retry is a new call. A 401 here is the second one: after the first the
 * whole attempt already ran once more (REQ-AUTH-008).
 */
// implements: REQ-SYS-013
function userKeyError(spec: OperationSpec, error: unknown, userRole: boolean): unknown {
  if (!(error instanceof HemError)) return error;
  const retry = 'call again to retry: it reads a new nonce';
  if (error instanceof HemBadRequestError && error.status === 400) {
    const why = userRole
      ? 'the proof did not check out (the current passphrase is not the one the device holds for the user, or the nonce expired or was already used)'
      : 'the proof did not check out (the nonce expired or was already used)';
    return copyError(error, {}, `${spec.name}: HTTP 400 — the device refused the user-key change: ${why}; the user key is unchanged and the nonce is spent; ${retry}`);
  }
  if (error instanceof HemForbiddenError && error.status === 403) {
    return copyError(error, {}, `${spec.name}: HTTP 403 — the token may not change the user key (it needs the exact scope system:config and the user or master role; an external-authenticator token is refused)`);
  }
  if (error instanceof HemUnauthenticatedError && error.status === 401) {
    return copyError(error, {}, `${spec.name}: HTTP 401 — the token was refused again, after a new login and a new configuration read; there is no third attempt; ${retry}`);
  }
  if (error instanceof HemDeviceStateError && error.status === 409) {
    return copyError(error, {}, `${spec.name}: HTTP 409 — the device is busy, or another configuration write was saved after the read; nothing was written; ${retry}`);
  }
  if (error instanceof HemOperationFailedError && error.status === 406) {
    return copyError(error, {}, `${spec.name}: HTTP 406 — the device could not write the configuration; the running user key is the old one, but the next boot may restore the new one from the configuration copy (OAS 2264-2278)`);
  }
  return error;
}

function validate32(value: unknown, parameter: string): string {
  if (!(value instanceof Uint8Array) || value.length !== 32) {
    throw new HemValidationError(`Invalid ${parameter}: must be a Uint8Array of exactly 32 bytes`, { parameter });
  }
  return bytesToBase64(value);
}

/** Description prefix of a pairing record: `EXTAID` followed by the 32-byte pairing id (OAS 1138-1142, 1158-1162). */
const PAIRING_RECORD_HINT = 'check the key records whose description starts with EXTAID (keys.search) and delete the one with this pid to undo the pairing';

/** The `ext/init` statuses with their 1.3.1 meanings (OAS 1068-1082, 1093, 1114-1116). */
// implements: REQ-AUTH-023
const EXT_INIT_MEANINGS: Readonly<Partial<Record<number, string>>> = {
  400: 'the device refused epk: its X25519 agreement fails (a low-order point)',
  403: 'the token may not pair: it needs the scope auth:ext:pair or system:config (exact value) and the user role (a master or app token is refused)',
  409: EXT_STATE_CONFLICT,
};

/** The `ext/validate` statuses with their 1.3.1 meanings (OAS 1143-1156, 1175, 1190-1229). */
// implements: REQ-AUTH-024
const EXT_VALIDATE_MEANINGS: Readonly<Partial<Record<number, string>>> = {
  400: `the device refused the reply (a bad pid, label or epk claim, or an app key the repository rejects); a low-order epk claim is found only after the app's key was stored, so the app key may already be stored: ${PAIRING_RECORD_HINT}`,
  401: "the app's reply was refused: malformed, wrongly signed, expired, or its nonce unknown, older than 24 hours or already used",
  403: 'the token may not pair: it needs the scope auth:ext:pair or system:config (exact value) and the user role (a master or app token is refused)',
  406: "storing the app's key failed (a flash write error, or the key repository could not be read for the same-key check)",
  409: 'the app is already paired (its key is stored), key storage is full or not ready, or the device is busy, uninitialised or in a self-test failure state',
  500: `the device failed, and the app key may already be stored: ${PAIRING_RECORD_HINT}`,
};

/** The `ext/mac` statuses with their 1.3.1 meanings (OAS 1243-1247, 1258, 1292-1294). */
// implements: REQ-AUTH-025
const EXT_MAC_MEANINGS: Readonly<Partial<Record<number, string>>> = {
  403: 'the token may not ask for the proof: it needs the scope auth:ext:pair or system:config (exact value) and the user role (a master or app token is refused)',
  409: EXT_STATE_CONFLICT,
  500: 'the device could not compute the proof: epk is a low-order X25519 point (its agreement fails), or the device failed',
};

/** Parameters of {@link AuthApi.requestApproval}. */
export interface ApprovalRequestParams {
  /** Key provided by the approval relay: canonical padded standard base64 of 32 bytes (forwarded as given, so a URL-safe or unpadded form is refused). */
  epk: string;
  /** Scope to ask the paired apps to approve: a value or a set of 1 to 8 values, see {@link Scope}. */
  scope: Scope;
  /**
   * Context copied into the request, 1 to 64 bytes as UTF-8 (not
   * characters). Firmware 1.3.x binds it into the request's nonce: the
   * app's reply must carry exactly the same `ctx`, or
   * {@link AuthApi.redeemApproval} fails with 401
   * (`HemUnauthenticatedError`). Leave it unset unless the approving app is
   * known to echo it.
   */
  ctx?: string | undefined;
  /** Note shown to the approver, 1 to 128 bytes as UTF-8 (not characters); one-way, not bound and not echoed. */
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
  /** The scope that was requested (see {@link Scope}); the token is cached under it. */
  scope: Scope;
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
   * Log in for `scope` now, or reuse a valid cached token that covers it,
   * and report the session: the scope, every value of the serving token,
   * the role the device granted and the expiry — never the token. Logins
   * otherwise happen at the first operation that needs them; this call lets
   * a server confirm its credentials before it serves traffic.
   *
   * `scope` is one value or a set of 1 to 8 values; the scope rules are
   * stated once, at {@link Scope}, and a scope that breaks them raises
   * `HemValidationError` with no request. A set is obtained in one login —
   * or, in mobile login mode, one approval — and the token then serves
   * every operation that needs any of its values: this is how a caller
   * prefetches the scopes it will use. A later call with the same set in
   * another order, or with some of its values, makes no request.
   *
   * Failures are those of the login itself: `HemUnauthenticatedError` for a
   * wrong passphrase, `HemUnsupportedError` for a client without
   * credentials; a device 400 raises `HemBadRequestError` naming the
   * requested scope.
   *
   * @remarks Token scope: none (obtains the token for `scope`). Introduced in M1. Scope sets: M4.
   */
  login(scope: Scope, options?: CallOptions): Promise<SessionInfo>;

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
   * request for `scope` — one value or a set, under the rules of
   * {@link Scope}, checked before sending — addressed to the paired apps.
   * The result is opaque and is handed to the approval relay. A 403 (device
   * clock not set) runs one check-in and repeats the request once, like a
   * login; a 400 raises `HemBadRequestError` naming the requested scope.
   * `ctx` and `note` are limited in UTF-8 bytes; `ctx` is bound into the
   * request, so the app's reply must carry the same `ctx` (see
   * {@link ApprovalRequestParams.ctx}). The device seals the scope for at
   * most the first 8 paired apps.
   *
   * Device call: `POST /api/auth/ext/request`.
   *
   * @throws HemValidationError when `epk` is not canonical padded standard base64 of 32 bytes, the scope breaks the rules of {@link Scope}, `ctx` is not 1 to 64 bytes or `note` not 1 to 128 bytes as UTF-8; nothing is sent.
   * @throws HemBadRequestError (400) when the device refused the request: `epk` is a low-order X25519 point, or a field breaks its rule (OAS 1312-1316).
   * @throws HemDeviceStateError (409) when the device is busy, not initialised or in a self-test failure state.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  requestApproval(params: ApprovalRequestParams, options?: CallOptions): Promise<ApprovalRequest>;

  /**
   * Mobile approval, device step 2: redeem a paired app's reply for a bearer
   * token. The token is cached under `scope` — the scope that was
   * requested, checked against {@link Scope} before sending — with the
   * expiry from its `exp` claim (300 seconds when it has none), and is used by every
   * later call needing that scope; the result describes the session (scope,
   * role, expiry) and never holds the token. The device does not compare
   * the approved scope with the requested one (OAS 1452-1454).
   *
   * Device call: `POST /api/auth/ext/token`.
   *
   * @throws HemUnauthenticatedError (401) when the reply is invalid, expired or already used, or its `ctx` differs from the request's — then the reply's nonce is not consumed and the reply with the right `ctx` can still be redeemed (OAS 1432-1438). It is final: this call is never retried through a login.
   * @throws HemOperationFailedError (406) for an unknown pairing, a key mismatch, an undecryptable scope, or an approved scope that breaks the scope rules.
   * @throws HemDeviceStateError (409) when the device is busy, not initialised or in a self-test failure state.
   * @throws HemForbiddenError (403) when the device clock is not set.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  redeemApproval(params: RedeemApprovalParams, options?: CallOptions): Promise<SessionInfo>;

  /**
   * Start a mobile approval of `scope`: a value or a set of up to 8 values
   * approved with one push, under the rules of {@link Scope} (checked before
   * the relay or the device is asked anything). Obtain the relay's key, ask the
   * device for an authorization request (`ext/request`) and submit it to
   * the approval relay. If the broker refuses the request because the
   * device clock has drifted, one check-in runs and the sequence is
   * repeated once. Continue with {@link AuthApi.pollApproval} or
   * {@link AuthApi.waitForApproval}.
   *
   * @throws HemUnsupportedError when the client has no approval relay.
   * @remarks Token scope: none. Introduced in M1.
   */
  beginApproval(scope: Scope, details?: ApprovalDetails, options?: CallOptions): Promise<PendingApproval>;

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
   * {@link AuthApi.beginApproval} followed by {@link AuthApi.waitForApproval};
   * `scope` follows the rules of {@link Scope}.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  approve(scope: Scope, details?: ApprovalDetails, options?: WaitOptions): Promise<SessionInfo>;

  /**
   * The provisioning challenge of a factory-fresh device: the same material
   * as a login challenge, without `lbl`, plus the hardware genuineness token
   * when the device sends one. Exists only while the device is
   * uninitialised. No check-in is run here: a 403 means the device clock is
   * not set and a check-in is needed first ({@link SystemApi.checkin}).
   *
   * Device call: `GET /api/auth/init`.
   *
   * @throws HemForbiddenError (403) when the device clock is not set; the device checks this first (OAS 863-864).
   * @throws HemDeviceStateError (409) when the device is already initialised, busy or in a self-test failure state (OAS 908-911).
   * @remarks Token scope: none. Introduced in M3. On firmware 1.3.1 "already initialised" is 409 (was 406) and `genuine` is optional.
   */
  initChallenge(options?: CallOptions): Promise<InitChallenge>;

  /**
   * Provision a factory-fresh device in one dedicated call: fetch the
   * provisioning challenge, derive the user and master key pairs from the
   * two passphrases with the login derivation (PBKDF2-HMAC-SHA256, salted
   * with the challenge `eid`), put their public keys into the configuration
   * and submit it as a JWT signed with the master key, the way Encedo
   * Manager provisions and the C client confirmed on a device. One-shot:
   * the passphrases and the device policy given here are the only ones the
   * device will ever have; the call is never repeated automatically. An
   * issued `system:config` token is cached in the session (never returned);
   * `tokenIssued` says whether there was one. Works over plain HTTP, which
   * a fresh device without TLS material needs. Construct the client with
   * the user passphrase to go on working with the device afterwards.
   *
   * The self-test mode is not sent, so the device keeps CC mode (all
   * self-tests run, OAS 9649-9657).
   *
   * After the reply a device with mass storage (PPA) formats its disks in
   * the background; until that is done every call except
   * {@link SystemApi.status} and {@link SystemApi.version} is refused with
   * 409 (`HemDeviceStateError`), and `system.status()` reports the format
   * progress (OAS 157-166, 966-969). This call does not wait for it.
   *
   * Device calls: `GET /api/auth/init`, `POST /api/auth/init`.
   *
   * @throws HemValidationError when a configuration field is missing or breaks its limit; nothing is sent.
   * @throws HemForbiddenError (403) when the device clock is not set.
   * @throws HemDeviceStateError (409) when the device is already initialised, busy or in a self-test failure state.
   * @throws HemOperationFailedError (406) when writing the configuration failed: the device is still uninitialised and the call can be made again, with a new challenge (OAS 1035-1037).
   * @throws HemDeviceError (500) when the device failed after the configuration may already have been stored: check `system.status()` before anything else (OAS 1045-1054).
   * @remarks Token scope: none. Introduced in M3. Reworked in M4 for firmware 1.3.1 (policy, byte limits, storage modes, optional token, CSR as DER bytes, 409 for "already initialised").
   */
  provision(params: ProvisionParams, options?: CallOptions): Promise<ProvisionResult>;

  /**
   * Change the user passphrase: rotate the device's user key to the one
   * derived from `newPassphrase`. The configuration is read for this
   * attempt — the device's identity key, session key (`spk`) and a nonce —
   * the new key is derived as for login (PBKDF2-HMAC-SHA256, salted with
   * the identity key), and `userkey`, `userkey_hmac` and `userkey_nonce` go
   * together in one configuration write. The proof `userkey_hmac` is
   * HMAC-SHA256 over the nonce, keyed by the role of the session's
   * `system:config` token (OAS 2247-2255):
   *
   * - **user role** (`sub` `U`): X25519(new private key, `spk`) followed by
   *   X25519(current private key, `spk`), 64 bytes — the current user
   *   passphrase is proven too, with the key this client derived for its
   *   login. Afterwards this client's credential is the new key and every
   *   cached token is dropped; the next call logs in with it.
   * - **master role** (`sub` `M`, a client constructed with the master
   *   passphrase: recovery of a forgotten user passphrase):
   *   X25519(new private key, `spk`) alone, 32 bytes. The client keeps its
   *   master credential and its tokens.
   *
   * The nonce is accepted once, within 15 minutes, and is spent even by a
   * refused proof (OAS 2057-2058, 10630-10639): the call never sends a
   * nonce twice, and a retry after an error is a new call, which reads a new
   * nonce. A 401 on the write comes before the device looks at the proof
   * (OAS 2237-2240), so after one the whole attempt runs once more — a new
   * login, a new read and nonce, a new proof — and a second 401 is raised.
   * Neither passphrase appears in a request, an error or a log.
   * A client in mobile login mode cannot change the passphrase; it fails
   * before any request.
   *
   * Device calls: `GET /api/system/config`, `POST /api/system/config`.
   *
   * @throws HemValidationError when `newPassphrase` is not a non-empty string; nothing is sent.
   * @throws HemUnsupportedError on a mobile-mode client, or for a token of an external authenticator; nothing is sent.
   * @throws HemBadRequestError (400) when the device refused the proof — for the user role the current passphrase is not the device's, or the nonce expired or was used; the user key is unchanged and the nonce spent (OAS 2249-2255).
   * @throws HemForbiddenError (403) when the token's scope or role may not change the user key: an external-authenticator token is refused (OAS 2232-2233).
   * @throws HemUnauthenticatedError (401) when the device refused the token of the write again after the attempt ran once more with a new login and a new nonce; there is no third attempt.
   * @throws HemDeviceStateError (409) when the device is busy or another configuration write was saved after the read; nothing was written.
   * @throws HemOperationFailedError (406) when the device could not write its configuration.
   * @remarks Token scope: `system:config`. Introduced in M3. Reworked in M4 for firmware 1.3.1 (the user-role proof covers the current key, the master-role recovery form, 400 for a refused proof, a 401 re-runs the attempt with a new nonce).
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
   * @throws HemBadRequestError (400) when the device refused `epk`: its X25519 agreement fails (a low-order point, OAS 1075).
   * @throws HemDeviceStateError (409) when the device is busy, not initialised or in a self-test failure state.
   * @remarks Token scope: `auth:ext:pair`. Introduced in M3.
   */
  pairingRequest(epk: Uint8Array, options?: CallOptions): Promise<PairingRequest>;

  /**
   * Mobile-app pairing step 2: submit the app's reply; the device stores
   * the app's key — a key record whose description is `EXTAID` followed by
   * `pid` and whose label is the one the app chose — and returns its key id
   * and a confirmation code to compare with the app's display. The device
   * pairs any number of apps, but an approval request is sealed only for
   * the first 8 pairings it finds (OAS 1164-1165). Removing a pairing is a
   * key delete of the returned key id. The device demands the user role
   * (see {@link AuthApi.pairingRequest}).
   *
   * Device call: `POST /api/auth/ext/validate`.
   *
   * @throws HemDeviceStateError (409) when the app is already paired, key storage is full or not ready, or the device is busy, uninitialised or in a self-test failure state.
   * @throws HemOperationFailedError (406) when storing the app's key failed.
   * @throws HemBadRequestError (400) when the device refused the reply; a low-order `epk` claim is found only after the key was stored (OAS 1152-1156), so the message names the `EXTAID` key records to check.
   * @throws HemDeviceError (500) when the device failed, possibly with the key already stored; the message names the `EXTAID` key records to check.
   * @throws HemUnauthenticatedError (401) when the reply was refused (malformed, wrongly signed, expired, or its nonce unknown or used).
   * @remarks Token scope: `auth:ext:pair`. Introduced in M3. On firmware 1.3.1 "already paired" is 409 (was 406) and there is no limit of 8 pairings.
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
   * @throws HemDeviceError (500) when `epk` is a low-order X25519 point (its agreement fails, OAS 1292-1294) or the device failed.
   * @throws HemDeviceStateError (409) when the device is busy, not initialised or in a self-test failure state.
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
  login(scope: Scope, options?: CallOptions): Promise<SessionInfo> {
    // implements: REQ-AUTH-028 — checked before any request (the session checks again; the check is pure).
    checkScope(scope);
    // implements: REQ-NET-014 — a login is a token acquisition and carries no request ID, but a bad one is still refused.
    validateRequestId(options?.requestId);
    return this.#session.login(scope, options);
  }

  logout(): void {
    this.#session.logout();
  }

  // implements: REQ-AUTH-014
  async requestApproval(params: ApprovalRequestParams, options: CallOptions = {}): Promise<ApprovalRequest> {
    // implements: REQ-API-018 — the relay's key is forwarded as given, so it must already be strict base64 (OAS 362-366, 9848-9852).
    const epk = validateBase64(params?.epk, 'epk', { bytes: 32 });
    // implements: REQ-AUTH-028, REQ-AUTH-029 — the 1.3.1 grammar (OAS 1376-1379); a string for one value, the array for a set (OAS 1361).
    const scopes = checkScope(params.scope);
    // implements: REQ-API-020 — ctx and note are limited in UTF-8 bytes (OAS 1318-1326).
    const body: Record<string, unknown> = { epk, scope: scopeClaim(scopes), ...checkApprovalDetails({ ctx: params.ctx, note: params.note }) };
    const spec = AUTH_EXT_REQUEST;
    const r = await this.#recovery
      .once(
        () => invoke(this.#context, spec, { body }, options),
        (error) => error instanceof HemForbiddenError && error.status === 403,
        options,
      )
      .catch((error: unknown) => {
        // implements: REQ-AUTH-028 — the residual device 400 names the requested scope.
        throw explainStatus(spec.name, error, {
          400: `the device refused the request: epk is a low-order X25519 point, or ctx, note or the scope breaks its rule (requested scope ${describeScope(scopes)})`,
          403: 'the device clock is not set, and no check-in set it; run system.checkin',
          409: EXT_STATE_CONFLICT,
        });
      });
    return { authreq: readString(spec, r, 'authreq'), epk: readString(spec, r, 'epk') };
  }

  // implements: REQ-AUTH-015
  async redeemApproval(params: RedeemApprovalParams, options?: CallOptions): Promise<SessionInfo> {
    const authreply = checkLength(params?.authreply, 'authreply', 1, Number.MAX_SAFE_INTEGER);
    const scope = asRequested(params.scope, checkScope(params.scope));
    const token = await redeemReply(this.#context, authreply, options);
    // Without a readable exp claim the token is kept for the device's default of 5 minutes (OAS 1455-1458).
    return this.#session.store(scope, { token });
  }

  // implements: REQ-AUTH-018
  beginApproval(scope: Scope, details?: ApprovalDetails, options?: CallOptions): Promise<PendingApproval> {
    return this.engine.begin(scope, details, options);
  }

  async pollApproval(pending: PendingApproval, options?: CallOptions): Promise<{ status: 'pending' } | { status: 'approved'; session: SessionInfo }> {
    const result = await this.engine.poll(pending, options);
    if (result.status !== 'approved') return result;
    return { status: 'approved', session: this.#session.store(pending.scope, { token: result.token }) };
  }

  // implements: REQ-AUTH-018
  async waitForApproval(pending: PendingApproval, options?: WaitOptions): Promise<SessionInfo> {
    const token = await this.engine.wait(pending, options);
    return this.#session.store(pending.scope, { token });
  }

  async approve(scope: Scope, details?: ApprovalDetails, options?: WaitOptions): Promise<SessionInfo> {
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
      throw initError(spec.name, error);
    }
    const genuine = optional(readString, spec, r, 'genuine');
    const challenge: InitChallenge = {
      eid: readString(spec, r, 'eid'),
      spk: readString(spec, r, 'spk'),
      jti: readString(spec, r, 'jti'),
      exp: readInteger(spec, r, 'exp'),
      ...(genuine === undefined ? {} : { genuine }),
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

  // implements: REQ-AUTH-022, REQ-AUTH-031, REQ-API-012 — the one dedicated call that provisions.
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
    let r;
    try {
      r = await invoke(this.#context, spec, { body: { init } }, options);
    } catch (error) {
      throw initError(spec.name, error);
    }
    const instanceid = readString(spec, r, 'instanceid');
    // Only `instanceid` is required: the token is absent when the device could not build one (OAS 9686-9692).
    const token = optional(readString, spec, r, 'token');
    const rebootRequired = optional(readBoolean, spec, r, 'reboot_required');
    const csr = optional(readBase64, spec, r, 'csr');
    const genuine = optional(readString, spec, r, 'genuine');
    const tokenIssued = token !== undefined && token !== '';
    // The reference: a system:config bearer with an 8-hour lifetime (OAS 992); its exp claim decides when it is renewed.
    if (tokenIssued) this.#session.store('system:config', { token, requestedExp: Math.floor(this.#now() / 1000) + 8 * 3600 });
    return {
      instanceid,
      tokenIssued,
      ...(rebootRequired === undefined ? {} : { rebootRequired }),
      ...(csr === undefined ? {} : { csr }),
      ...(genuine === undefined ? {} : { genuine }),
    };
  }

  // implements: REQ-SYS-013, REQ-API-009 — neither passphrase reaches a request, an error or a log: only derived public keys and the proof go out.
  async changePassphrase(newPassphrase: string, options?: CallOptions): Promise<void> {
    const passphrase = requireText(newPassphrase, 'newPassphrase');
    // implements: REQ-NET-014 — the call logs in before its first operation request: refused before that login.
    validateRequestId(options?.requestId);
    const spec = AUTH_USERKEY_ROTATE;
    if (this.#mobileMode) {
      throw new HemUnsupportedError(`${spec.name}: only a passphrase client can change the passphrase — the device demands the user or master role`, { operation: spec.name });
    }
    let key: LoginKey | undefined;
    for (let attempt = 1; ; attempt += 1) {
      // The proof form follows the role of the token the write goes with (OAS 2247-2255): logged in first, so the role is known before the read.
      const { role } = await this.#session.login('system:config', options);
      if (role === undefined) throw new HemProtocolError(`${spec.name}: the system:config token names no role (sub), so the proof form cannot be chosen`, { operation: spec.name });
      if (role.kind === 'app') {
        throw new HemUnsupportedError(`${spec.name}: an external-authenticator token cannot change the user key (the device answers 403, OAS 2232-2233)`, { operation: spec.name });
      }
      const userRole = role.kind === 'user';
      if (userRole && !this.#session.holdsKey) {
        throw new HemUnsupportedError(`${spec.name}: a user-role change proves the current passphrase, and this client holds no passphrase-derived key`, { operation: spec.name });
      }
      // A fresh read for every attempt: its nonce is accepted once, within 15 minutes (OAS 2057-2058).
      const read: OperationSpec = { ...SYSTEM_CONFIG, name: spec.name, required: ['eid', 'spk', 'nonce'] };
      const config = await invoke(this.#authenticated, read, {}, options);
      const eid = readString(read, config, 'eid');
      const spk = readBase64(read, config, 'spk');
      const nonce = readString(read, config, 'nonce');
      const nonceBytes = readBase64(read, config, 'nonce');
      if (spk.length !== 32) throw new HemProtocolError(`${spec.name}: response field "spk" is not a 32-byte key`, { operation: spec.name });
      // The new key depends on the passphrase and the eid only, so a second attempt for the same eid reuses it.
      const derived = key !== undefined && key.eid === eid ? key : deriveLoginKey(passphrase, eid);
      const [newKey, current] = await Promise.all([derived, userRole ? this.#session.currentKey(eid) : Promise.resolve(null)]);
      key = newKey;
      const mac = await buildUserKeyProof(newKey, current, spk, nonceBytes);
      // `userkey_nonce` is the read's nonce text unchanged (OAS 10630-10639).
      const body = { userkey: bytesToBase64(newKey.publicKey), userkey_hmac: bytesToBase64(mac), userkey_nonce: nonce };
      try {
        await invoke(this.#authenticated, spec, { body }, options);
      } catch (error) {
        // implements: REQ-AUTH-008 — the device checks the token before the handler (OAS 2237-2240), so a 401 leaves the nonce unspent: the whole attempt runs once more, with a new login, a new read and a new nonce; the refused request itself is never re-sent (REQ-SYS-013).
        if (attempt === 1 && error instanceof HemUnauthenticatedError && error.status === 401) continue;
        throw userKeyError(spec, error, userRole);
      }
      // A master-role session keeps its own (master) credential and tokens; a user-role one continues with the new key.
      if (userRole) this.#session.replaceCredential(newKey);
      return;
    }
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
    const context = this.#pairingContext(spec);
    const r = await invoke(context, spec, { body }, options).catch((error: unknown) => {
      throw explainStatus(spec.name, error, EXT_INIT_MEANINGS);
    });
    return { request: readString(spec, r, 'request'), eid: readBase64(spec, r, 'eid') };
  }

  // implements: REQ-AUTH-024
  async pairingReply(params: PairingReplyParams, options?: CallOptions): Promise<PairingResult> {
    const spec = AUTH_EXT_VALIDATE;
    const pid = validate32(params?.pid, 'pid');
    const reply = checkLength(params.reply, 'reply', 1, Number.MAX_SAFE_INTEGER);
    const context = this.#pairingContext(spec);
    const r = await invoke(context, spec, { body: { pid, reply } }, options).catch((error: unknown) => {
      throw explainStatus(spec.name, error, EXT_VALIDATE_MEANINGS);
    });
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
    const context = this.#pairingContext(spec);
    const r = await invoke(context, spec, { body }, options).catch((error: unknown) => {
      throw explainStatus(spec.name, error, EXT_MAC_MEANINGS);
    });
    return { nonce: readBase64(spec, r, 'nonce'), mac: readBase64(spec, r, 'mac'), eid: readBase64(spec, r, 'eid') };
  }
}
