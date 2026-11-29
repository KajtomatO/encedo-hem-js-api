/**
 * The pairing engine: register a pairing with the relay, hand the caller
 * what the phone must be shown, wait for the app, store the pairing on the
 * device and tell the relay.
 *
 * @packageDocumentation
 */
import { base64ToBytes, bytesToBase64 } from '../codec/base64.js';
import { utf8Encode } from '../codec/utf8.js';
import { sha256 } from '../crypto/webcrypto.js';
import {
  HemAbortError,
  HemApprovalTimeoutError,
  HemError,
  HemRelayError,
  HemTimeoutError,
  HemUnreachableError,
  HemUnsupportedError,
  HemValidationError,
  copyError,
} from '../errors.js';
import { type PairingCheck, type PairingHandle, type PairingRelay, isPairingCheck, isPairingHandle } from '../relay/pairing.js';
import { guardRelay, isString } from '../relay/http.js';
import { type CallOptions, MAX_TIMER_MS, validateRequestId } from '../transport/transport.js';

/** Default interval between checks for the app's answer, in milliseconds. */
export const DEFAULT_PAIRING_POLL_INTERVAL_MS = 5_000;
/** Default time limit of a pairing wait, in milliseconds. */
export const DEFAULT_PAIRING_TIMEOUT_MS = 300_000;

/** The device facts the engine needs from the configuration read. */
export interface PairingDeviceIdentity {
  /** The identity key as the device sends it (base64). */
  readonly eid: string;
  readonly user: string;
  readonly email: string;
  readonly hostname: string;
}

/** The device calls the engine uses. */
export interface PairingDeviceCalls {
  identity(options: CallOptions): Promise<PairingDeviceIdentity>;
  request(epk: Uint8Array, options: CallOptions): Promise<{ request: string; eid: Uint8Array }>;
  reply(params: { pid: Uint8Array; reply: string }, options: CallOptions): Promise<{ kid: string; code: Uint8Array }>;
}

/** A registered pairing, waiting for the app: everything the phone must be shown. */
export interface PendingPairing extends PairingHandle {
  /**
   * The text to encode in the QR code the Encedo app scans: compact JSON
   * with `link`, `hash` (standard base64 of SHA-256 over `request`, which
   * the app verifies against what the link serves), `user`, `email` and
   * `hostname`, as Encedo Manager composes it.
   */
  readonly payload: string;
  /** The device details in the payload, for display next to the code. */
  readonly device: { readonly user: string; readonly email: string; readonly hostname: string };
  /** The device's pairing request, as registered with the relay. */
  readonly request: string;
  /** The device's identity key. */
  readonly eid: Uint8Array;
}

/** Options of a pairing wait. */
export interface PairingWaitOptions {
  signal?: AbortSignal | undefined;
  /** How long to wait for the app, in milliseconds; default 300 000. */
  timeoutMs?: number | undefined;
  /** Interval between checks, in milliseconds; default 5 000. */
  intervalMs?: number | undefined;
}

/** Options of {@link AuthApi.pair}: the wait options plus the hand-over callback. */
export interface PairOptions extends PairingWaitOptions {
  /** Called with the registered pairing before the wait begins: show `payload` as a QR code. */
  onReady?: ((pending: PendingPairing) => void) | undefined;
}

/** The result of a pairing: the stored key and the confirmation code. */
export interface PairingOutcome {
  /** Key id of the app's key; deleting it removes the pairing. */
  readonly kid: string;
  /** 32-byte confirmation code to compare with the app's display. */
  readonly code: Uint8Array;
}

/**
 * Failures of one check that leave the wait running: only the relay's check
 * leg is retried — a failure of the device call or of the final relay step
 * ends the wait, since the device may already hold the pairing.
 */
function isTransient(error: unknown): boolean {
  if (!(error instanceof HemError) || error.operation !== 'relay.pairing.check') return false;
  if (error instanceof HemUnreachableError || error instanceof HemTimeoutError) return true;
  return error instanceof HemRelayError && (error.status === undefined || error.status >= 500);
}

function abortError(signal: AbortSignal): HemAbortError {
  return new HemAbortError('auth.waitForPairing: cancelled by the caller', { operation: 'auth.waitForPairing', cause: signal.reason });
}

function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError(signal));
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortError(signal as AbortSignal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function positive(value: number | undefined, fallback: number, parameter: string): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > MAX_TIMER_MS) {
    throw new HemValidationError(`Invalid ${parameter}: must be a positive number of milliseconds up to ${MAX_TIMER_MS}`, { parameter });
  }
  return value;
}

/** The QR payload of the Encedo app, byte for byte as Encedo Manager builds it. */
// implements: REQ-AUTH-026
export async function pairingPayload(link: string, request: string, device: { user: string; email: string; hostname: string }): Promise<string> {
  const hash = bytesToBase64(await sha256(utf8Encode(request)));
  return JSON.stringify({ link, hash, user: device.user, email: device.email, hostname: device.hostname });
}

/** Runs mobile-app pairings through a relay. */
// implements: REQ-AUTH-026
export class PairingEngine {
  readonly #relay: PairingRelay | null;
  readonly #device: PairingDeviceCalls;

  constructor(relay: PairingRelay | null, device: PairingDeviceCalls) {
    this.#relay = relay;
    this.#device = device;
  }

  #requireRelay(): PairingRelay {
    if (!this.#relay) throw new HemUnsupportedError('Pairing needs a pairing relay; this client has none', { operation: 'auth.beginPairing' });
    return this.#relay;
  }

  /**
   * Configuration read → relay key bound to the device → the device's
   * pairing request → registration with the relay → the payload for the
   * phone. Nothing waits here.
   */
  async begin(options: CallOptions = {}): Promise<PendingPairing> {
    // implements: REQ-NET-014 — refused before anything is sent.
    validateRequestId(options.requestId);
    const relay = this.#requireRelay();
    const relayOptions = { signal: options.signal };
    const identity = await this.#device.identity(options);
    const epk = await guardRelay('relay.pairing.getKey', () => relay.getKey(identity.eid, relayOptions), isString);
    let epkBytes: Uint8Array;
    try {
      epkBytes = base64ToBytes(epk);
    } catch (error) {
      throw new HemRelayError('relay.pairing.getKey: the relay key is not base64', { operation: 'relay.pairing.getKey', cause: error });
    }
    const request = await this.#device.request(epkBytes, options);
    const handle = await guardRelay('relay.pairing.register', () => relay.register({ epk, eid: identity.eid, request: request.request }, relayOptions), isPairingHandle);
    const device = { user: identity.user, email: identity.email, hostname: identity.hostname };
    return { rid: handle.rid, link: handle.link, payload: await pairingPayload(handle.link, request.request, device), device, request: request.request, eid: request.eid };
  }

  /** Check once; when the app has answered, store the pairing on the device and tell the relay. */
  async poll(pending: PendingPairing, options: CallOptions = {}): Promise<{ status: 'pending' } | { status: 'paired'; outcome: PairingOutcome }> {
    // implements: REQ-NET-014 — refused before the relay check, so a reply is never fetched and then dropped.
    validateRequestId(options.requestId);
    const relay = this.#requireRelay();
    const outcome: PairingCheck = await guardRelay('relay.pairing.check', () => relay.check(pending.rid, { signal: options.signal }), isPairingCheck);
    if (outcome.status === 'pending') return { status: 'pending' };
    let pid: Uint8Array;
    try {
      pid = base64ToBytes(outcome.pid);
    } catch (error) {
      throw new HemRelayError('relay.pairing.check: the pairing id is not base64', { operation: 'relay.pairing.check', cause: error });
    }
    const stored = await this.#device.reply({ pid, reply: outcome.reply }, options);
    try {
      await guardRelay('relay.pairing.finalise', () => relay.finalise(pending.rid, { kid: stored.kid, code: bytesToBase64(stored.code) }, { signal: options.signal }).then(() => undefined), (v): v is undefined => v === undefined);
    } catch (error) {
      // The device already holds the pairing: name the key so the caller can remove it.
      const message = `relay.pairing.finalise: the relay was not told about the pairing, but the device already stores the app's key ${stored.kid}; delete that key to undo the pairing`;
      throw error instanceof HemRelayError ? copyError(error, {}, message) : new HemRelayError(message, { operation: 'relay.pairing.finalise', cause: error });
    }
    return { status: 'paired', outcome: stored };
  }

  /** Poll at the interval until the app answers or the time limit, at least once. */
  async wait(pending: PendingPairing, options: PairingWaitOptions = {}): Promise<PairingOutcome> {
    const limit = positive(options.timeoutMs, DEFAULT_PAIRING_TIMEOUT_MS, 'timeoutMs');
    const interval = positive(options.intervalMs, DEFAULT_PAIRING_POLL_INTERVAL_MS, 'intervalMs');
    const deadline = Date.now() + limit;
    const { signal } = options;
    let lastFailure: unknown;
    for (;;) {
      if (signal?.aborted) throw abortError(signal);
      try {
        const result = await this.poll(pending, { signal });
        if (result.status === 'paired') return result.outcome;
      } catch (error) {
        if (!isTransient(error)) throw error;
        lastFailure = error;
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new HemApprovalTimeoutError(`auth.pairing: the app did not answer within ${limit} ms`, {
          operation: 'auth.waitForPairing',
          ...(lastFailure === undefined ? {} : { cause: lastFailure }),
        });
      }
      await sleep(Math.min(interval, remaining), signal);
    }
  }
}
