// Live: 401, 403 and 404 provoked on the device (firmware 1.3.1: a missing key
// is 404, OAS 346, 4627-4630), their error classes, the raw bodies of the error
// responses, and the plain-HTTP refusal that never reaches the device (the 418
// path, OAS 289-296). Findings go to the run log (prefix `[errors]`).
import { afterAll, beforeAll, expect, it } from 'vitest';
import { HemClient, HemDeviceError, HemForbiddenError, HemNotFoundError, HemTlsRequiredError, HemUnauthenticatedError, createNodeFetch } from '../../src/index.js';
import { contextOf } from '../../src/client.js';
import type { FetchFunction, TransportRequest } from '../../src/transport/transport.js';
import { describeDevice, deviceClient, requireDevice } from '../support/integration-env.js';
import { TestKeys } from '../support/test-keys.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[errors] ${label}: ${JSON.stringify(value)}\n`);
}

/** Keeps the status and the raw body length of every response that is not 2xx. */
class ErrorBodies {
  readonly seen: { path: string; status: number; bodyBytes: number; contentType: string | null }[] = [];
  readonly fetch: FetchFunction;

  constructor(inner: FetchFunction = createNodeFetch()) {
    this.fetch = async (input, init) => {
      const response = await inner(input, init);
      if (response.status < 200 || response.status > 299) {
        const body = new Uint8Array(await response.clone().arrayBuffer());
        this.seen.push({ path: new URL(input).pathname, status: response.status, bodyBytes: body.length, contentType: response.headers.get('content-type') });
      }
      return response;
    };
  }
}

const describeError = (error: unknown): unknown =>
  error instanceof Error ? { name: error.name, status: (error as { status?: number }).status, bodyText: (error as { bodyText?: string }).bodyText ?? null } : String(error);

describeDevice('error mapping on the device', () => {
  let bodies: ErrorBodies;
  let client: HemClient;
  let keys: TestKeys;
  let kid: string;

  beforeAll(async () => {
    bodies = new ErrorBodies();
    client = deviceClient({ fetch: bodies.fetch });
    keys = new TestKeys(client);
    kid = await keys.create({ type: 'SHA2-256' });
  }, 120_000);

  afterAll(async () => {
    await keys?.cleanup();
    log('error responses seen', bodies.seen);
    // verifies: REQ-API-003 — every error response from the device had an empty body.
    expect(bodies.seen.length).toBeGreaterThanOrEqual(4);
    expect(bodies.seen.filter((r) => r.bodyBytes !== 0)).toEqual([]);
  }, 120_000);

  // verifies: REQ-API-002, REQ-API-003
  it('maps 401 to HemUnauthenticatedError: a wrong passphrase, and a present but invalid bearer', async () => {
    const env = requireDevice();
    const wrong = new HemClient({ url: env.url, passphrase: 'not-the-passphrase', fetch: bodies.fetch, minIntervalMs: env.paceMs, clockRecovery: false });
    const login = await wrong.keys.list().catch((e: unknown) => e);
    log('wrong passphrase', describeError(login));
    expect(login).toBeInstanceOf(HemUnauthenticatedError);
    expect((login as HemUnauthenticatedError).status).toBe(401);

    const request: TransportRequest = { operation: 'test.list', method: 'GET', path: '/api/keymgmt/list', bearer: 'not.a.token', tlsOnly: true };
    const bearer = await contextOf(client).transport.send(request).catch((e: unknown) => e);
    log('invalid bearer', describeError(bearer));
    expect(bearer).toBeInstanceOf(HemUnauthenticatedError);
  });

  // verifies: REQ-API-002, REQ-API-003
  it('maps 403 to HemForbiddenError: a crypto call with a token of another scope', async () => {
    const context = contextOf(client);
    const error = await context.tokens
      .withToken('keymgmt:list', {}, (token) =>
        context.transport.send({
          operation: 'test.hmac',
          method: 'POST',
          path: '/api/crypto/hmac/hash',
          body: JSON.stringify({ kid, msg: 'AQID' }),
          bearer: token,
          tlsOnly: true,
        }),
      )
      .catch((e: unknown) => e);
    log('hmac with a keymgmt:list token', describeError(error));
    expect(error).toBeInstanceOf(HemForbiddenError);
    expect((error as HemForbiddenError).status).toBe(403);
  });

  // verifies: REQ-API-002, REQ-API-003
  it('maps 404 to HemNotFoundError: get and delete of a key that does not exist', async () => {
    const missing = 'ffffffffffffffffffffffffffffffff';
    const get = await client.keys.get(missing).catch((e: unknown) => e);
    const del = await client.keys.delete(missing).catch((e: unknown) => e);
    log('missing key', { get: describeError(get), delete: describeError(del) });
    for (const error of [get, del]) {
      expect(error).toBeInstanceOf(HemNotFoundError);
      expect(error).toBeInstanceOf(HemDeviceError);
      expect((error as HemNotFoundError).code).toBe('NOT_FOUND');
      expect((error as HemNotFoundError).status).toBe(404);
    }
  });

  // verifies: REQ-API-002
  it('refuses a key call on an http: client with HemTlsRequiredError before anything is sent', async () => {
    const env = requireDevice();
    let sent = 0;
    const counting: FetchFunction = (input, init) => {
      sent += 1;
      return bodies.fetch(input, init);
    };
    const plain = new HemClient({ url: env.url.replace(/^https:/, 'http:'), passphrase: env.passphrase, fetch: counting, minIntervalMs: env.paceMs, clockRecovery: false });
    const error = await plain.keys.get(kid).catch((e: unknown) => e);
    log('key call over http:', describeError(error));
    expect(error).toBeInstanceOf(HemTlsRequiredError);
    expect(sent).toBe(0);
  });
});
