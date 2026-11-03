/**
 * TLS-recovery relay: presents the device's attestation token to the Encedo
 * provisioning cloud and returns the TLS bundle it issues. The bundle is
 * opaque to the library: its private key is encrypted to the device's secure
 * element and reaches the device byte for byte.
 *
 * @packageDocumentation
 */
import { HemRelayError } from '../errors.js';
import { type FetchFunction, validateTimeout } from '../transport/transport.js';
import { type RelayCallOptions, relayFetch, relayRequest, relayStatusError } from './http.js';

/** A TLS bundle as the provisioning cloud returns it: a JSON object with at least `crt`. */
export type TlsBundleObject = Readonly<Record<string, unknown>> & { readonly crt: string };

/** Whether a relay resolved with a usable bundle: a JSON object carrying a `crt` string. */
export function isTlsBundleObject(value: unknown): value is TlsBundleObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && typeof (value as { crt?: unknown }).crt === 'string';
}

/**
 * Obtains TLS material for a device from a provisioning service. Implement
 * it to route recovery through your own infrastructure; pass
 * `tlsRecoveryRelay: null` to the client to disable recovery.
 *
 * @since M3
 */
// implements: REQ-SYS-032
export interface TlsRecoveryRelay {
  /** Present the device's `genuine` attestation token; resolve with the bundle to install, unchanged. */
  obtainBundle(genuine: string, options?: RelayCallOptions): Promise<TlsBundleObject>;
}

/** Default provisioning endpoint: issues a bundle for the `my.ence.do` identity. */
export const ENCEDO_TLS_REGISTER_URL = 'https://api.encedo.com/domain/register/my';

/** Options of {@link EncedoTlsRecoveryRelay}. */
export interface EncedoTlsRecoveryRelayOptions {
  /** Register endpoint; default `https://api.encedo.com/domain/register/my`. Devices on a custom domain use their own. */
  url?: string | undefined;
  /** `fetch` for the cloud; default `globalThis.fetch`. Never the device `fetch`: the reply carries key material. */
  fetch?: FetchFunction | undefined;
  /** Time limit of the call in milliseconds; default 30 000. */
  timeoutMs?: number | undefined;
}

/**
 * The default TLS-recovery relay: `POST {genuine}` to the Encedo
 * provisioning cloud, unauthenticated, which answers with the bundle
 * `{emp, key, crt, …}` — as https://github.com/KajtomatO/encedo-hem-c-api
 * performs it and restored HTTPS on a device with. A reply that is not a
 * JSON object with `crt`, or any non-2xx status, raises `HemRelayError`
 * with the cloud's status and body.
 *
 * @since M3
 */
// implements: REQ-SYS-032
export class EncedoTlsRecoveryRelay implements TlsRecoveryRelay {
  readonly url: string;
  readonly #fetch: FetchFunction | undefined;
  readonly #timeoutMs: number | undefined;

  constructor(options: EncedoTlsRecoveryRelayOptions = {}) {
    this.url = options.url ?? ENCEDO_TLS_REGISTER_URL;
    this.#fetch = options.fetch;
    this.#timeoutMs = options.timeoutMs === undefined ? undefined : validateTimeout(options.timeoutMs);
  }

  async obtainBundle(genuine: string, options?: RelayCallOptions): Promise<TlsBundleObject> {
    const operation = 'relay.tlsRecovery';
    const response = await relayRequest(relayFetch(this.#fetch, operation), operation, this.url, { method: 'POST', body: { genuine } }, this.#timeoutMs, options);
    if (response.status < 200 || response.status > 299) throw relayStatusError(operation, response);
    if (!isTlsBundleObject(response.json)) {
      throw new HemRelayError(`${operation}: the cloud delivered no usable bundle (no JSON object with "crt")`, {
        operation,
        status: response.status,
        ...(response.text === '' ? {} : { body: response.json ?? response.text, bodyText: response.text }),
      });
    }
    return response.json;
  }
}
