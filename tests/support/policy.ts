// The device policy as the target reports it (OAS 380-384, 9655-9664), for the
// live tests whose outcome depends on it: they read it in the same run and assert
// the branch it prescribes, never skip because of it (REQ-TEST-014). Read through
// the library (`DeviceConfig.policy`, STEP-M4A-080).
// implements: REQ-TEST-014 — policy-dependent live tests read the module's own policy.
import type { FetchFunction } from '../../src/transport/transport.js';
import { deviceClient, deviceTransport } from './device-env.js';

/** One request a {@link RequestRecorder} saw: the path and whether it carried a bearer token. */
export interface SeenRequest {
  readonly method: string;
  readonly path: string;
  readonly authorization: boolean;
}

/**
 * The device transport, wrapped: records each request (path, bearer present)
 * and keeps the raw `policy` member of the last configuration reply, so a
 * test can compare `DeviceConfig.policy` with what the device sent, and the
 * member names of the last status reply, for the record of fields the
 * library does not map.
 */
export class RequestRecorder {
  readonly requests: SeenRequest[] = [];
  /** The `policy` member of the last `GET /api/system/config` reply, as sent. */
  rawPolicy: unknown;
  /** The member names of the last 200 `GET /api/system/status` reply, sorted, as sent (the parser drops unknown members). */
  statusFields: readonly string[] | undefined;
  readonly fetch: FetchFunction;

  constructor(inner: FetchFunction = deviceTransport()) {
    this.fetch = async (input, init) => {
      const path = new URL(input).pathname;
      const method = init.method ?? 'GET';
      const headers = (init.headers ?? {}) as Record<string, string>;
      this.requests.push({ method, path, authorization: Object.keys(headers).some((name) => name.toLowerCase() === 'authorization') });
      const response = await inner(input, init);
      if (method === 'GET' && path === '/api/system/config' && response.status === 200) {
        this.rawPolicy = ((await response.clone().json()) as { policy?: unknown }).policy;
      }
      if (method === 'GET' && path === '/api/system/status' && response.status === 200) {
        this.statusFields = Object.keys((await response.clone().json()) as Record<string, unknown>).sort();
      }
      return response;
    };
  }
}

let cached: Promise<readonly string[]> | undefined;

/** The policy names the target reports (`DeviceConfig.policy`), read once per test file with the user passphrase. */
export function readDevicePolicy(): Promise<readonly string[]> {
  cached ??= deviceClient()
    .system.config()
    .then((config) => config.policy);
  return cached;
}
