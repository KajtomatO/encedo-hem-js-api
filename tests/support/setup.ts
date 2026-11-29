// Test setup for every unit test file, in Node and in the browser.
// supports: REQ-TEST-001 — the global `fetch` is replaced with one that fails
// the test, so a request that was not substituted cannot reach the network.
import { afterEach } from 'vitest';

const violations: string[] = [];

function describeRequest(input: RequestInfo | URL, init?: RequestInit): string {
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
  const url = input instanceof Request ? input.url : String(input);
  return `${method.toUpperCase()} ${url}`;
}

/** The guard installed as `globalThis.fetch`. */
export const blockedFetch: typeof globalThis.fetch = (input, init) => {
  const request = describeRequest(input, init);
  violations.push(request);
  return Promise.reject(new Error(`Unit tests must not use the network: unsubstituted fetch of ${request}`));
};

/** Return and clear the requests the guard has blocked so far in this test. */
export function takeNetworkViolations(): string[] {
  return violations.splice(0);
}

// The runtime's own fetch, kept once (before the first replacement) for loopbackFetch.
const NATIVE_FETCH = Symbol.for('encedo-hem-sdk.test.nativeFetch');
const store = globalThis as unknown as Record<symbol, typeof globalThis.fetch | undefined>;
store[NATIVE_FETCH] ??= globalThis.fetch;

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * The runtime's own `fetch`, limited to the loopback address: for tests that
 * run a local server and need the real `fetch` behaviour (undici in Node).
 * Any other host fails like an unsubstituted fetch.
 */
export const loopbackFetch: typeof globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const native = store[NATIVE_FETCH];
  if (!LOOPBACK.has(url.hostname) || native === undefined || native === blockedFetch) return blockedFetch(input, init);
  return native.call(globalThis, input, init);
};

globalThis.fetch = blockedFetch;

// A blocked request fails its test even when the code under test swallowed the rejection.
afterEach(() => {
  const blocked = takeNetworkViolations();
  globalThis.fetch = blockedFetch;
  if (blocked.length > 0) {
    throw new Error(`Unit test attempted network access: ${blocked.join(', ')}`);
  }
});
