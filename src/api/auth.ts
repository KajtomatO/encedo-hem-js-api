/**
 * Auth device calls used by the session engine: the login challenge and the
 * login proof. Neither carries a token.
 *
 * @packageDocumentation
 */
import { HemError, HemProtocolError, copyError } from '../errors.js';
import type { CallOptions } from '../transport/transport.js';
import { type BindingContext, type OperationSpec, invoke, readInteger, readString } from './core.js';
import { base64ToBytes } from '../codec/base64.js';

export const AUTH_CHALLENGE: OperationSpec = {
  name: 'auth.challenge',
  group: 'auth',
  method: 'GET',
  path: '/api/auth/token',
  scope: null,
  tlsOnly: false,
  required: ['exp', 'spk', 'jti', 'lbl', 'eid'],
};

export const AUTH_LOGIN: OperationSpec = {
  name: 'auth.login',
  group: 'auth',
  method: 'POST',
  path: '/api/auth/token',
  scope: null,
  tlsOnly: false,
  required: ['token'],
  sensitive: true,
};

/** Login challenge from `GET /api/auth/token`. */
export interface LoginChallenge {
  /** Device identity public key, base64 text; also the PBKDF2 salt. */
  readonly eid: string;
  /** Per-boot session public key, base64 text of 32 bytes. */
  readonly spk: string;
  /** Single-use nonce. */
  readonly jti: string;
  /** Proof submission deadline, device time, Unix seconds. */
  readonly exp: number;
  /** Configured user label. */
  readonly lbl: string;
}

/** Fetch a login challenge. */
// implements: REQ-AUTH-001
export async function getChallenge(context: BindingContext, options?: CallOptions): Promise<LoginChallenge> {
  const spec = AUTH_CHALLENGE;
  const r = await invoke(context, spec, {}, options);
  const challenge = {
    eid: readString(spec, r, 'eid'),
    spk: readString(spec, r, 'spk'),
    jti: readString(spec, r, 'jti'),
    exp: readInteger(spec, r, 'exp'),
    lbl: readString(spec, r, 'lbl'),
  };
  let spk: Uint8Array;
  try {
    spk = base64ToBytes(challenge.spk);
  } catch (error) {
    throw new HemProtocolError(`${spec.name}: response field "spk" is not valid base64`, { operation: spec.name, cause: error });
  }
  if (spk.length !== 32) throw new HemProtocolError(`${spec.name}: response field "spk" is not a 32-byte key`, { operation: spec.name });
  return challenge;
}

/** Submit a login proof; returns the issued bearer token. */
// implements: REQ-AUTH-001
export async function postProof(context: BindingContext, proof: string, options?: CallOptions): Promise<string> {
  const r = await invoke(context, AUTH_LOGIN, { body: { auth: proof } }, options);
  if (typeof r['token'] !== 'string' || r['token'] === '') {
    throw new HemProtocolError(`${AUTH_LOGIN.name}: response field "token" is not a string`, { operation: AUTH_LOGIN.name });
  }
  return r['token'];
}

export const AUTH_EXT_REQUEST: OperationSpec = {
  name: 'auth.requestApproval',
  group: 'auth',
  method: 'POST',
  path: '/api/auth/ext/request',
  scope: null,
  tlsOnly: false,
  required: ['authreq', 'epk'],
};

export const AUTH_EXT_TOKEN: OperationSpec = {
  name: 'auth.redeemApproval',
  group: 'auth',
  method: 'POST',
  path: '/api/auth/ext/token',
  scope: null,
  tlsOnly: false,
  required: ['token'],
  sensitive: true,
};

/**
 * The meaning one call gives a status: the error keeps its class, status and
 * body, and its message says what the status means for this call. Statuses
 * without an entry pass through unchanged.
 */
export function explainStatus(operation: string, error: unknown, meanings: Readonly<Partial<Record<number, string>>>): unknown {
  if (!(error instanceof HemError) || error.status === undefined) return error;
  const meaning = meanings[error.status];
  return meaning === undefined ? error : copyError(error, {}, `${operation}: HTTP ${error.status} — ${meaning}`);
}

/** The 409 of the external-authenticator calls (OAS 1073, 1147, 1312, 1417): the device state, before anything else is checked. */
export const EXT_STATE_CONFLICT = 'the device is busy, not initialised or in a self-test failure state';

/**
 * The `ext/token` statuses with their 1.3.1 meanings (OAS 1417-1438,
 * 1495-1528). A 401 is final: the reply is never re-sent through a login.
 */
// implements: REQ-AUTH-015
export const EXT_TOKEN_MEANINGS: Readonly<Partial<Record<number, string>>> = {
  401: "the app's reply is invalid, expired or already used, or its ctx differs from the request's — then the reply's nonce is not consumed and the reply with the right ctx can still be redeemed (OAS 1432-1438)",
  403: 'the device clock is not set; run a check-in (system.checkin) and begin a new approval',
  406: 'unknown pairing, key mismatch, undecryptable scope, or an approved scope that breaks the scope rules (OAS 1515-1525)',
  409: EXT_STATE_CONFLICT,
};

/** Redeem a paired app's reply for a bearer token (no caching). */
// implements: REQ-AUTH-015
export async function redeemReply(context: BindingContext, authreply: string, options?: CallOptions): Promise<string> {
  let r;
  try {
    r = await invoke(context, AUTH_EXT_TOKEN, { body: { authreply } }, options);
  } catch (error) {
    throw explainStatus(AUTH_EXT_TOKEN.name, error, EXT_TOKEN_MEANINGS);
  }
  const token = r['token'];
  if (typeof token !== 'string' || token === '') {
    throw new HemProtocolError(`${AUTH_EXT_TOKEN.name}: response field "token" is not a string`, { operation: AUTH_EXT_TOKEN.name });
  }
  return token;
}

/**
 * Provisioning of a factory-fresh device (M3): both calls are
 * unauthenticated. On 1.3.1 `genuine` is optional in the challenge (an EPA
 * without a bootstrap attestation key leaves it out, OAS 9408-9428) and only
 * `instanceid` is required in the reply (OAS 9671-9692).
 */
export const AUTH_INIT_CHALLENGE: OperationSpec = {
  name: 'auth.initChallenge',
  group: 'auth',
  method: 'GET',
  path: '/api/auth/init',
  scope: null,
  tlsOnly: false,
  required: ['exp', 'spk', 'jti', 'eid'],
};

export const AUTH_INIT: OperationSpec = {
  name: 'auth.provision',
  group: 'auth',
  method: 'POST',
  path: '/api/auth/init',
  scope: null,
  tlsOnly: false,
  required: ['instanceid'],
  sensitive: true,
};

/**
 * User-key rotation (M3): the three fields on the configuration write,
 * always together (OAS 10605-10639). The nonce is single use, so a 401 does
 * not re-send the request (OAS 10630-10639); `auth.changePassphrase` runs
 * the whole attempt once more instead, with a new read and nonce.
 */
export const AUTH_USERKEY_ROTATE: OperationSpec = {
  name: 'auth.changePassphrase',
  group: 'system',
  method: 'POST',
  path: '/api/system/config',
  scope: 'system:config',
  tlsOnly: false,
  required: ['updated'],
  singleUse: true,
};

/** Mobile-app pairing (M3): the device demands the user role for all three. */
export const AUTH_EXT_INIT: OperationSpec = {
  name: 'auth.pairingRequest',
  group: 'auth',
  method: 'POST',
  path: '/api/auth/ext/init',
  scope: 'auth:ext:pair',
  tlsOnly: false,
  required: ['request', 'eid'],
};

export const AUTH_EXT_VALIDATE: OperationSpec = {
  name: 'auth.pairingReply',
  group: 'auth',
  method: 'POST',
  path: '/api/auth/ext/validate',
  scope: 'auth:ext:pair',
  tlsOnly: false,
  required: ['kid', 'code'],
};

export const AUTH_EXT_MAC: OperationSpec = {
  name: 'auth.identityProof',
  group: 'auth',
  method: 'POST',
  path: '/api/auth/ext/mac',
  scope: 'auth:ext:pair',
  tlsOnly: false,
  required: ['nonce', 'mac', 'eid'],
};

/** Operations of this module. */
export const AUTH_OPERATIONS: readonly OperationSpec[] = [
  AUTH_CHALLENGE,
  AUTH_LOGIN,
  AUTH_EXT_REQUEST,
  AUTH_EXT_TOKEN,
  AUTH_INIT_CHALLENGE,
  AUTH_INIT,
  AUTH_USERKEY_ROTATE,
  AUTH_EXT_INIT,
  AUTH_EXT_VALIDATE,
  AUTH_EXT_MAC,
];
