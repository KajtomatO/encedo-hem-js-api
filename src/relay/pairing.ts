/**
 * Pairing relay: carries the device's pairing request to a mobile app and
 * the app's reply back, and tells the broker when the pairing is stored.
 * Everything it carries is opaque to the library.
 *
 * @packageDocumentation
 */
import { type FetchFunction, validateTimeout } from '../transport/transport.js';
import { ENCEDO_NOTIFY_URL } from './approval.js';
import { type RelayCallOptions, relayFetch, relayRequest, relayStatusError, relayString } from './http.js';

/** What the relay needs to register a pairing. */
export interface PairingRegistration {
  /** The relay's key the device's request was made for (`epk`), base64 of 32 bytes. */
  readonly epk: string;
  /** The device's identity key as the device sends it (`eid`), base64. */
  readonly eid: string;
  /** The device's pairing request (`request`). */
  readonly request: string;
}

/** A registered pairing, as the relay reports it. */
export interface PairingHandle {
  /** The relay's handle for {@link PairingRelay.check} and {@link PairingRelay.finalise}. */
  readonly rid: string;
  /** The link the mobile app opens to fetch the request; shown to it in a QR code. */
  readonly link: string;
}

/** Outcome of one check of a registered pairing. */
export type PairingCheck = { readonly status: 'pending' } | { readonly status: 'completed'; readonly pid: string; readonly reply: string };

/** Whether a relay's `check` resolved with a well-formed {@link PairingCheck}. */
export function isPairingCheck(value: unknown): value is PairingCheck {
  if (typeof value !== 'object' || value === null) return false;
  const { status, pid, reply } = value as { status?: unknown; pid?: unknown; reply?: unknown };
  if (status === 'completed') return typeof pid === 'string' && typeof reply === 'string';
  return status === 'pending';
}

/** Whether a relay's `register` resolved with a well-formed {@link PairingHandle}. */
export function isPairingHandle(value: unknown): value is PairingHandle {
  if (typeof value !== 'object' || value === null) return false;
  const { rid, link } = value as { rid?: unknown; link?: unknown };
  return typeof rid === 'string' && rid !== '' && typeof link === 'string';
}

/** What the device returned for the app's reply, passed on to the relay unchanged. */
export interface PairingConfirmation {
  /** Key id of the stored app key. */
  readonly kid: string;
  /** The confirmation code, base64 as the device sent it. */
  readonly code: string;
}

/**
 * Carries mobile-app pairing between the client and the app. Implement it
 * to route pairing through your own infrastructure; pass
 * `pairingRelay: null` to the client to disable the pairing operation (the
 * three device calls still work).
 *
 * @since M3
 */
// implements: REQ-AUTH-026
export interface PairingRelay {
  /** The key to use as `epk` in the device's pairing request, bound to the device identified by `eid` (base64 of 32 bytes). */
  getKey(eid: string, options?: RelayCallOptions): Promise<string>;
  /** Register the device's pairing request; resolves with the handle and the link for the app. */
  register(registration: PairingRegistration, options?: RelayCallOptions): Promise<PairingHandle>;
  /** Check once whether the app has answered. */
  check(rid: string, options?: RelayCallOptions): Promise<PairingCheck>;
  /** Tell the relay the device stored the pairing. */
  finalise(rid: string, confirmation: PairingConfirmation, options?: RelayCallOptions): Promise<void>;
}

/** Options of {@link EncedoPairingRelay}. */
export interface EncedoPairingRelayOptions {
  /** Broker base URL; default `https://api.encedo.com/notify`. */
  url?: string | undefined;
  /** `fetch` for the broker; default `globalThis.fetch`. Never the device `fetch`. */
  fetch?: FetchFunction | undefined;
  /** Time limit of one broker call in milliseconds; default 30 000. */
  timeoutMs?: number | undefined;
}

/**
 * The default pairing relay, for the Encedo notification broker. The broker
 * API is undocumented; these calls were reconstructed and confirmed against
 * the live broker by https://github.com/KajtomatO/encedo-hem-c-api and can
 * change without notice:
 *
 * | Operation | Broker call | Result |
 * |---|---|---|
 * | getKey | `POST /session` with `{eid}` | `{epk, exp, paired}` |
 * | register | `POST /register/init` with `{epk, eid, request}` | `{rid, link}` |
 * | check | `GET /register/check/<rid>` | 202 pending; 200 `{pid, reply}` |
 * | finalise | `POST /register/finalise/<rid>` with `{kid, code}` | 200 |
 *
 * The key must come from the device-bound `POST /session`: the broker
 * refuses a registration made with a key from the bare `GET /session`.
 * Any other status raises `HemRelayError` carrying the broker's status and
 * body.
 *
 * @since M3
 */
// implements: REQ-AUTH-026
export class EncedoPairingRelay implements PairingRelay {
  readonly url: string;
  readonly #fetch: FetchFunction | undefined;
  readonly #timeoutMs: number | undefined;

  constructor(options: EncedoPairingRelayOptions = {}) {
    this.url = (options.url ?? ENCEDO_NOTIFY_URL).replace(/\/+$/, '');
    this.#fetch = options.fetch;
    this.#timeoutMs = options.timeoutMs === undefined ? undefined : validateTimeout(options.timeoutMs);
  }

  async getKey(eid: string, options?: RelayCallOptions): Promise<string> {
    const operation = 'relay.pairing.getKey';
    const response = await relayRequest(relayFetch(this.#fetch, operation), operation, `${this.url}/session`, { method: 'POST', body: { eid } }, this.#timeoutMs, options);
    if (response.status < 200 || response.status > 299) throw relayStatusError(operation, response);
    return relayString(operation, response, 'epk');
  }

  async register(registration: PairingRegistration, options?: RelayCallOptions): Promise<PairingHandle> {
    const operation = 'relay.pairing.register';
    const body = { epk: registration.epk, eid: registration.eid, request: registration.request };
    const response = await relayRequest(relayFetch(this.#fetch, operation), operation, `${this.url}/register/init`, { method: 'POST', body }, this.#timeoutMs, options);
    if (response.status < 200 || response.status > 299) throw relayStatusError(operation, response);
    return { rid: relayString(operation, response, 'rid'), link: relayString(operation, response, 'link') };
  }

  async check(rid: string, options?: RelayCallOptions): Promise<PairingCheck> {
    const operation = 'relay.pairing.check';
    const url = `${this.url}/register/check/${encodeURIComponent(rid)}`;
    const response = await relayRequest(relayFetch(this.#fetch, operation), operation, url, { method: 'GET' }, this.#timeoutMs, options);
    if (response.status === 202) return { status: 'pending' };
    if (response.status === 200) return { status: 'completed', pid: relayString(operation, response, 'pid'), reply: relayString(operation, response, 'reply') };
    throw relayStatusError(operation, response);
  }

  async finalise(rid: string, confirmation: PairingConfirmation, options?: RelayCallOptions): Promise<void> {
    const operation = 'relay.pairing.finalise';
    const url = `${this.url}/register/finalise/${encodeURIComponent(rid)}`;
    const body = { kid: confirmation.kid, code: confirmation.code };
    const response = await relayRequest(relayFetch(this.#fetch, operation), operation, url, { method: 'POST', body }, this.#timeoutMs, options);
    if (response.status < 200 || response.status > 299) throw relayStatusError(operation, response);
  }
}
