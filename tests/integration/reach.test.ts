// Live: the device is reached by hostname and by IP address with the TLS trust the
// README documents; its certificate and Node's transport failure classes are
// recorded in the run log (prefix `[reach]`) for the REQ findings. On the local
// virtual HEM the trust is the module's Caddy root (EHEM_TEST_CACERT) and the
// certificate is Caddy's, not the device's (docs/FW-1.3.1-DIFFERENCES.md D-01).
import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { type DetailedPeerCertificate, connect, rootCertificates } from 'node:tls';
import { expect, it } from 'vitest';
import { HemClient, HemUnreachableError, createNodeFetch } from '../../src/index.js';
import type { FetchFunction } from '../../src/transport/transport.js';
import { describeDevice, deviceClient, deviceFetch, requireDevice } from '../support/integration-env.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[reach] ${label}: ${typeof value === 'string' ? value : JSON.stringify(value)}\n`);
}

function describeError(error: unknown): unknown {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause as { code?: unknown; message?: unknown; name?: unknown } | undefined;
  return { name: error.name, message: error.message, cause: cause === undefined ? undefined : { name: cause.name, code: cause.code, message: cause.message } };
}

/** A `fetch` that logs every response body it sees, for the record. */
function recording(inner: FetchFunction): FetchFunction {
  return async (input, init) => {
    const response = await inner(input, init);
    const copy = typeof response.clone === 'function' ? response.clone() : response;
    log(`${init.method ?? 'GET'} ${new URL(input).pathname} → ${response.status}`, await copy.text());
    return response;
  };
}

interface Certificate {
  subject: unknown;
  issuer: unknown;
  validFrom: string;
  validTo: string;
  /** Subjects of the chain as sent, leaf first. */
  chain: unknown[];
}

/** The port of a device URL. */
const portOf = (url: URL): number => (url.port === '' ? (url.protocol === 'http:' ? 80 : 443) : Number(url.port));

/** Read the certificate chain over a plain TLS handshake. Verification is off here because this only reads. */
function peerCertificate(host: string, port: number, servername: string): Promise<Certificate> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port, servername, rejectUnauthorized: false }, () => {
      const leaf = socket.getPeerCertificate(true);
      const chain: unknown[] = [];
      for (let cert: DetailedPeerCertificate | undefined = leaf; cert !== undefined; cert = cert.issuerCertificate === cert ? undefined : cert.issuerCertificate) {
        chain.push(cert.subject);
      }
      socket.end();
      resolve({ subject: leaf.subject, issuer: leaf.issuer, validFrom: leaf.valid_from, validTo: leaf.valid_to, chain });
    });
    socket.on('error', reject);
  });
}

describeDevice('reaching the device', () => {
  // verifies: REQ-NET-002, REQ-SYS-001, REQ-SYS-002
  it('answers status and version by hostname, with the trust the environment gives', async () => {
    const env = requireDevice();
    const client = deviceClient({ fetch: recording(deviceFetch(env)) });
    const status = await client.system.status();
    log('status', status);
    expect(status.initialised).toBe(true);
    expect(status.uptime).toBeTypeOf('number');

    const version = await client.system.version();
    log('version', { ...version, fwk: `${version.fwk.length} bytes`, fws: `${version.fws.length} bytes` });
    // The firmware itself is checked once, by the gate of the global setup (REQ-TEST-010); no patch level is pinned here (REQ-TEST-011).
    expect(version.fwv.length).toBeGreaterThan(0);
    expect(version.hwv).toBeTypeOf('string');
  });

  // verifies: REQ-NET-002, REQ-NET-001, REQ-NET-012
  it('answers by IP address through a fetch that checks the certificate against the hostname', async () => {
    const env = requireDevice();
    const url = new URL(env.url);
    const host = url.hostname;
    const literal = host.startsWith('[') ? host.slice(1, -1) : host;
    // The first address the system resolver gives; an IPv6 one goes in brackets, the port is kept.
    const ip = isIP(literal) ? literal : (await lookup(host)).address;
    log('ip address', ip);
    const byIpUrl = new URL(env.url);
    byIpUrl.hostname = isIP(ip) === 6 ? `[${ip}]` : ip;
    const byIp = deviceClient({ url: byIpUrl.origin, fetch: deviceFetch(env, isIP(literal) ? {} : { servername: host }) });
    expect((await byIp.system.status()).initialised).toBe(true);
  });

  // verifies: REQ-NET-012, REQ-NET-001
  it('presents a certificate that is recorded; a fetch with an explicit CA list reaches it, one with a wrong anchor does not', async () => {
    const env = requireDevice();
    const url = new URL(env.url);
    const host = url.hostname;
    const cert = await peerCertificate(host, portOf(url), host);
    log('certificate', cert);
    expect(new Date(cert.validTo).getTime()).toBeGreaterThan(Date.now());

    // The README's CA method: the CA file of the environment as the only anchor, else Node's bundled roots.
    const anchors = env.caCert !== undefined ? [readFileSync(env.caCert, 'utf8')] : rootCertificates;
    log('explicit CA list', env.caCert !== undefined ? 'EHEM_TEST_CACERT only' : 'Node bundled roots');
    const explicit = deviceClient({ fetch: deviceFetch(env, { ca: anchors }) });
    expect((await explicit.system.status()).initialised).toBe(true);

    // Without that anchor (and without NODE_EXTRA_CA_CERTS) the library's default transport cannot verify a private CA.
    if (env.caCert !== undefined && process.env['NODE_EXTRA_CA_CERTS'] === undefined) {
      const untrusted = await deviceClient({ fetch: createNodeFetch() }).system.status().catch((e: unknown) => e);
      log('default trust against the private CA', describeError(untrusted));
      expect(untrusted).toBeInstanceOf(HemUnreachableError);
    }

    // The same method with a single root from another organisation, which cannot have issued the chain.
    const issuerOrganisation = (cert.issuer as { O?: string }).O ?? '';
    const unrelated = rootCertificates.find((pem) => !new X509Certificate(pem).subject.includes(`O=${issuerOrganisation}`));
    expect(unrelated).toBeDefined();
    const wrong = deviceClient({ fetch: deviceFetch(env, { ca: [unrelated as string] }) });
    const error = await wrong.system.status().catch((e: unknown) => e);
    log('wrong trust anchor', describeError(error));
    expect(error).toBeInstanceOf(HemUnreachableError);
  });

  // verifies: REQ-NET-006
  it('reports a name that does not resolve as HemUnreachableError', async () => {
    const env = requireDevice();
    const client = new HemClient({ url: 'https://no-such-host.invalid', fetch: deviceFetch(env) });
    const error = await client.system.status().catch((e: unknown) => e);
    log('unresolvable name', describeError(error));
    expect(error).toBeInstanceOf(HemUnreachableError);
  });

  // ARCHITECTURE.md §11 risk 3: firmware 1.2.2 closed TCP after every response; the Node transport uses one connection per request.
  it('answers ten consecutive calls through one client', async () => {
    const client = deviceClient();
    const started = Date.now();
    for (let i = 0; i < 10; i += 1) expect((await client.system.status()).initialised).toBe(true);
    log('ten status calls, ms', Date.now() - started);
  });
});
