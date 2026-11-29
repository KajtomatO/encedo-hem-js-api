// Live: the transport facts of firmware 1.3.1 that a device run can show — the
// caller's request ID goes out as X-Request-ID on the call's own requests and
// the device echoes it (OAS 111, 331); the logins carry none; the negotiated
// TLS protocol and cipher are recorded (OAS 46). Findings go to the run log
// (prefix `[transport]`). On the local virtual HEM TLS is Caddy's, not the
// device's (docs/FW-1.3.1-DIFFERENCES.md D-01, D-13): the TLS record is the
// proxy's and is not asserted beyond "TLS 1.2 or later".
import { readFileSync } from 'node:fs';
import { type TLSSocket, connect } from 'node:tls';
import { expect, it } from 'vitest';
import { HemValidationError } from '../../src/index.js';
import type { FetchFunction } from '../../src/transport/transport.js';
import { describeDevice, deviceClient, deviceTransport, requireDevice } from '../support/integration-env.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[transport] ${label}: ${typeof value === 'string' ? value : JSON.stringify(value)}\n`);
}

interface Exchange {
  readonly method: string;
  readonly path: string;
  readonly sentId: string | undefined;
  readonly status: number;
  readonly echoedId: string | null;
}

/** A `fetch` that records, per request, the X-Request-ID sent and the one the reply carries. */
function recording(inner: FetchFunction, into: Exchange[]): FetchFunction {
  return async (input, init) => {
    const response = await inner(input, init);
    const headers = (init.headers ?? {}) as Record<string, string>;
    into.push({ method: init.method ?? 'GET', path: new URL(input).pathname, sentId: headers['X-Request-ID'], status: response.status, echoedId: response.headers.get('x-request-id') });
    return response;
  };
}

/** The port of a device URL. */
const portOf = (url: URL): number => (url.port === '' ? 443 : Number(url.port));

describeDevice('transport of the device', () => {
  // verifies: REQ-NET-014, REQ-NET-009
  it('sends a request ID on the call and its echo comes back; the logins carry none', async () => {
    const exchanges: Exchange[] = [];
    const client = deviceClient({ fetch: recording(deviceTransport(), exchanges) });
    const status = await client.system.status({ requestId: 'ehem-status.1' });
    expect(status.uptime).toBeTypeOf('number');
    const page = await client.keys.list({ count: 1 }, { requestId: 'ehem-list_2' });
    expect(page.keys.length).toBeLessThanOrEqual(1);
    const id64 = `ehem-${'x'.repeat(59)}`;
    await client.system.version({ requestId: id64 });
    await client.system.status();
    log('exchanges', exchanges);

    const byPath = (path: string): Exchange[] => exchanges.filter((e) => e.path === path);
    expect(byPath('/api/system/status')[0]).toMatchObject({ sentId: 'ehem-status.1', status: 200 });
    expect(exchanges.filter((e) => e.path.startsWith('/api/keymgmt/list')).map((e) => e.sentId)).toEqual(['ehem-list_2']);
    expect(byPath('/api/system/version')[0]?.sentId).toBe(id64);
    // The logins of keys.list and the call without an ID send none.
    for (const login of byPath('/api/auth/token')) expect(login.sentId).toBeUndefined();
    expect(byPath('/api/system/status')[1]?.sentId).toBeUndefined();
    // OAS 331: a valid ID is echoed; a request without one gets none back.
    const echoes = exchanges.filter((e) => e.sentId !== undefined).map((e) => ({ sent: e.sentId, echoed: e.echoedId }));
    log('echo', echoes);
    for (const echo of echoes) expect(echo.echoed).toBe(echo.sent);
    for (const e of exchanges.filter((x) => x.sentId === undefined)) expect(e.echoedId).toBeNull();
  });

  // verifies: REQ-NET-014
  it('refuses an invalid request ID before anything is sent', async () => {
    const exchanges: Exchange[] = [];
    const client = deviceClient({ fetch: recording(deviceTransport(), exchanges) });
    const error = await client.system.status({ requestId: 'not valid' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect(exchanges).toEqual([]);
  });

  // verifies: REQ-NET-013
  it('records the negotiated TLS protocol and cipher', async () => {
    const env = requireDevice();
    const url = new URL(env.url);
    const ca = env.caCert === undefined ? undefined : readFileSync(env.caCert);
    const negotiated = await new Promise<{ protocol: string | null; cipher: string; alpn: string | false | null }>((resolve, reject) => {
      const socket: TLSSocket = connect({ host: url.hostname, port: portOf(url), servername: url.hostname, ...(ca === undefined ? {} : { ca }), rejectUnauthorized: !env.insecure }, () => {
        const result = { protocol: socket.getProtocol(), cipher: socket.getCipher().standardName, alpn: socket.alpnProtocol ?? null };
        socket.end();
        resolve(result);
      });
      socket.on('error', reject);
    });
    log('tls', negotiated);
    // The device speaks TLS 1.3 only (OAS 46); the virtual HEM's proxy also offers 1.2, so only "1.2 or later" is asserted.
    expect(negotiated.protocol).toMatch(/^TLSv1\.[23]$/);
  });
});
