// The device policy as the target reports it (OAS 380-384, 9655-9664), for the
// live tests whose outcome depends on it: they read it in the same run and assert
// the branch it prescribes, never skip because of it (REQ-TEST-014). Read below
// the library from the configuration reply until `DeviceConfig.policy` arrives
// with STEP-M4A-080.
// implements: REQ-TEST-014 — policy-dependent live tests read the module's own policy.
import type { FetchFunction } from '../../src/transport/transport.js';
import { deviceClient, deviceTransport } from './device-env.js';

/** One request a {@link PolicyRecorder} saw: the path and whether it carried a bearer token. */
export interface SeenRequest {
  readonly method: string;
  readonly path: string;
  readonly authorization: boolean;
}

/**
 * The device transport, wrapped: records each request (path, bearer present)
 * and keeps the `policy` member of the last configuration read (read below the
 * library until `DeviceConfig.policy` arrives with STEP-M4A-080).
 */
export class PolicyRecorder {
  readonly requests: SeenRequest[] = [];
  policy: unknown;
  readonly fetch: FetchFunction;

  constructor(inner: FetchFunction = deviceTransport()) {
    this.fetch = async (input, init) => {
      const path = new URL(input).pathname;
      const method = init.method ?? 'GET';
      const headers = (init.headers ?? {}) as Record<string, string>;
      this.requests.push({ method, path, authorization: Object.keys(headers).some((name) => name.toLowerCase() === 'authorization') });
      const response = await inner(input, init);
      if (method === 'GET' && path === '/api/system/config' && response.status === 200) {
        this.policy = ((await response.clone().json()) as { policy?: unknown }).policy;
      }
      return response;
    };
  }
}

let cached: Promise<readonly string[]> | undefined;

/** The policy names the target reports, read once per test file with the user passphrase. */
export function readDevicePolicy(): Promise<readonly string[]> {
  if (cached === undefined) {
    const recorder = new PolicyRecorder();
    cached = deviceClient({ fetch: recorder.fetch })
      .system.config()
      .then(() => {
        if (!Array.isArray(recorder.policy) || !recorder.policy.every((name) => typeof name === 'string')) throw new Error(`the configuration reply has no policy list (got ${JSON.stringify(recorder.policy)})`);
        return recorder.policy as string[];
      });
  }
  return cached;
}
