// logger.download when the device cuts the file short of its Content-Length
// (OAS 8299-8303), through the real transports: the built-in node:https one
// and Node's fetch (undici). A loopback server announces the full length,
// writes part of the file and closes the socket; login runs on the fake device.
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HemProtocolError, HemUnreachableError, createNodeFetch } from '../../src/index.js';
import { loggedInClient, loginDevice } from '../support/device.js';
import { loopbackFetch } from '../support/setup.js';

const FILE = new TextEncoder().encode('# Encedo nGINE FW v1.3.1\r\n1|1700000000|0|0|v2|key|sig\r\n2|1700000001|1|0|auth|data|sig\r\n');

let server: Server;
let base: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === '/api/logger/0000a1b2') {
      // An I/O error of the device mid-transfer: the full length is announced, part of it is sent.
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Length': String(FILE.length) });
      res.write(FILE.subarray(0, 20), () => res.socket?.destroy());
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Length': String(FILE.length) }).end(FILE);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

/** Logger paths go to the loopback server through `real`; everything else to the fake device. */
function routed(real: typeof globalThis.fetch): typeof globalThis.fetch {
  const fake = loginDevice();
  return (input, init) => {
    const url = new URL(String(input));
    return url.pathname.startsWith('/api/logger/') ? real(`${base}${url.pathname}`, init) : fake.fetch(input, init);
  };
}

const transports: [string, () => typeof globalThis.fetch][] = [
  ['the built-in node:https transport', () => createNodeFetch() as unknown as typeof globalThis.fetch],
  ["Node's fetch (undici)", () => loopbackFetch],
];

describe.each(transports)('logger.download of a cut file through %s', (_, make) => {
  // verifies: REQ-SYS-011, REQ-API-013
  it('raises HemProtocolError with status 200, caused by the HemUnreachableError of the dropped connection', async () => {
    const client = loggedInClient(loginDevice(), { fetch: routed(make()) });
    const error = await client.logger.download('0000a1b2').then(() => undefined, (e: unknown) => e);
    expect(error).toBeInstanceOf(HemProtocolError);
    expect((error as HemProtocolError).operation).toBe('logger.download');
    expect((error as HemProtocolError).status).toBe(200);
    expect((error as Error).message).toContain('the file is incomplete');
    const cause = (error as Error).cause;
    expect(cause).toBeInstanceOf(HemUnreachableError);
    expect((cause as HemUnreachableError).requestSent).toBe(true);
    expect((cause as HemUnreachableError).status).toBe(200);
  });

  // verifies: REQ-SYS-011
  it('returns a complete file unchanged', async () => {
    const client = loggedInClient(loginDevice(), { fetch: routed(make()) });
    const file = await client.logger.download('0000a1b3');
    expect(file.bytes).toEqual(FILE);
  });
});
