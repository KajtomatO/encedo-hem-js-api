/**
 * The Node.js device transport: `node:https` (or `node:http` for an `http:`
 * URL) instead of Node's built-in `fetch`, one connection per request.
 *
 * It was forced by firmware 1.2.2, which matched header names
 * case-sensitively while Node's `fetch` (undici) writes `content-length` in
 * lowercase (ARCHITECTURE.md §6 quirk 18), and which closed every connection
 * (quirk 19). Firmware 1.3.1 matches header names case-insensitively and
 * honours keep-alive (OAS 51, 298-319, 425-428), so neither quirk holds
 * any more. The transport is kept by decision (REQ-NET-013, ARCHITECTURE.md
 * D3; user decision 2026-11-29, standing approval):
 * - it is the same code as {@link createNodeFetch}, the documented custom-CA
 *   path, so the default and a custom trust behave alike;
 * - it reports whether a request had been sent when a connection dropped,
 *   which the restart operations rely on (REQ-API-013);
 * - one connection per request stays right: the client sends one request at
 *   a time anyway (REQ-NET-007), the device has only 3 HTTPS workers
 *   (OAS 45-46), and an idle kept-alive socket would hold one of them until
 *   the device drops it after 2 s, without a status (OAS 52). The device
 *   keeps a connection only when the request asks with
 *   `Connection: keep-alive` (OAS 298-302); this transport never does.
 *
 * The header names are still spelled as given (`Content-Length` included),
 * now harmless rather than needed. A browser never executes this module:
 * the only `node:` imports in `src/` are the dynamic ones below.
 *
 * @packageDocumentation
 */
import { HemUnsupportedError } from '../errors.js';
import type { FetchFunction } from './transport.js';

/** TLS trust of {@link createNodeFetch}; each option is passed to `node:https` as is. */
export interface NodeFetchOptions {
  /** Trust anchors in PEM, replacing the system roots — for a private or self-signed CA. */
  ca?: string | Uint8Array | readonly (string | Uint8Array)[] | undefined;
  /** Host name the certificate is checked against, for a device addressed by IP. */
  servername?: string | undefined;
  /** `false` accepts any certificate — for a laboratory only. */
  rejectUnauthorized?: boolean | undefined;
}

// The parts of node:http and node:https this module uses; typed here because the
// library build has no Node typings (tsconfig.build.json).
interface NodeResponse {
  statusCode?: number | undefined;
  headers: Record<string, string | string[] | undefined>;
  on(event: 'data', listener: (chunk: Uint8Array) => void): unknown;
  on(event: 'end', listener: () => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
}
interface NodeRequest {
  on(event: 'error', listener: (error: Error) => void): unknown;
  on(event: 'finish', listener: () => void): unknown;
  end(body?: Uint8Array): void;
}

/**
 * The property a rejection of this transport carries to say whether the
 * request had been written in full when the failure happened; the transport
 * wrapper reports it as `HemUnreachableError.requestSent`.
 */
export const REQUEST_SENT = 'hemRequestSent';

/**
 * The property a rejection of this transport carries when the response
 * headers had arrived and the body read then failed: the status the device
 * answered with. The transport wrapper reports such a failure as it does for
 * `fetch` (`HemUnreachableError` with that status and `requestSent: true`).
 */
export const RESPONSE_STATUS = 'hemResponseStatus';
interface NodeHttpModule {
  request(url: string, options: Record<string, unknown>, callback: (response: NodeResponse) => void): NodeRequest;
}

/** Whether this runtime is Node.js — the one where the client uses this transport by default. */
// implements: REQ-NET-013 — the single `process` reference in src/, allowed by REQ-BUILD-003 for this file.
export function isNode(): boolean {
  const p = (globalThis as { process?: { versions?: { node?: unknown } } }).process;
  return typeof p?.versions?.node === 'string';
}

/** The `node:http` or `node:https` module, loaded on first use. */
async function nodeModule(protocol: string): Promise<NodeHttpModule> {
  // @ts-ignore -- untyped in the library build (no Node typings there); the shape used is declared above.
  const mod = (await (protocol === 'http:' ? import('node:http') : import('node:https'))) as { default: NodeHttpModule };
  return mod.default;
}

function encodeBody(body: unknown): Uint8Array | undefined {
  if (body === undefined || body === null) return undefined;
  if (typeof body === 'string') return new TextEncoder().encode(body);
  if (body instanceof Uint8Array) return body;
  throw new TypeError('The Node transport sends string or Uint8Array bodies only');
}

/** The request headers as a plain record, spelled as given. */
function headerRecord(headers: HeadersInit | undefined): Record<string, string> {
  if (headers === undefined) return {};
  if (headers instanceof Headers) {
    // Headers lowercases every name; firmware 1.3.1 does not mind (OAS 51), and the transport never passes one.
    const out: Record<string, string> = {};
    headers.forEach((value, name) => {
      out[name] = value;
    });
    return out;
  }
  if (Array.isArray(headers)) return Object.fromEntries(headers as [string, string][]);
  return { ...(headers as Record<string, string>) };
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((n, chunk) => n + chunk.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * A response with the fields the transport reads, plus the body readers a
 * `fetch` wrapper may expect; the body can be read any number of times. Not
 * a `Response`: that constructor rejects statuses outside 200–599, which the
 * device uses (§6 quirk 3).
 */
function toResponse(status: number, raw: Record<string, string | string[] | undefined>, body: Uint8Array): Response {
  const headers = new Headers();
  for (const [name, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const item of value) headers.append(name, item);
    else headers.set(name, value);
  }
  const bytes = body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer;
  const text = (): string => new TextDecoder().decode(body);
  const like = {
    status,
    ok: status >= 200 && status < 300,
    type: 'basic',
    redirected: false,
    headers,
    arrayBuffer: () => Promise.resolve(bytes.slice(0)),
    text: () => Promise.resolve(text()),
    json: () => Promise.resolve(JSON.parse(text()) as unknown),
    clone: () => toResponse(status, raw, body),
  };
  return like as unknown as Response;
}

/**
 * A `fetch` for the device on Node.js, built on `node:https` (or `node:http`
 * for an `http:` URL), with the TLS trust given in `options`. It is what the
 * client uses by default on Node.js; pass the result as `fetch` when the
 * device certificate needs trust the system does not have, or the device is
 * addressed by IP. Throws `HemUnsupportedError` outside Node.js.
 *
 * Each request opens its own connection and closes it after the reply. The
 * device speaks TLS 1.3 only, with `TLS_CHACHA20_POLY1305_SHA256` and
 * `TLS_AES_256_GCM_SHA384` (OAS 46); Node's defaults offer both. A failed
 * handshake — an untrusted, expired or mismatched certificate — gets no HTTP
 * reply and is reported as `HemUnreachableError` with the TLS error as its
 * `cause` (OAS 48).
 *
 * @since M1
 */
// implements: REQ-NET-013
export function createNodeFetch(options: NodeFetchOptions = {}): FetchFunction {
  if (!isNode()) throw new HemUnsupportedError('createNodeFetch needs Node.js; in a browser the built-in fetch is used');
  const tls: Record<string, unknown> = {};
  if (options.ca !== undefined) tls['ca'] = options.ca;
  if (options.servername !== undefined) tls['servername'] = options.servername;
  if (options.rejectUnauthorized !== undefined) tls['rejectUnauthorized'] = options.rejectUnauthorized;

  return async (input, init) => {
    const url = new URL(input);
    const mod = await nodeModule(url.protocol);
    const body = encodeBody(init.body);
    const headers = headerRecord(init.headers);
    if (body !== undefined) headers['Content-Length'] = String(body.byteLength);
    const requestOptions: Record<string, unknown> = {
      method: init.method ?? 'GET',
      headers,
      // One connection per request (REQ-NET-013): no pooled agent, so Node asks for `Connection: close` and the
      // device closes after the reply (OAS 298-308); nothing idles on one of its 3 HTTPS workers (OAS 45-46, 52).
      agent: false,
      ...tls,
    };
    if (init.signal) requestOptions['signal'] = init.signal;
    return new Promise<Response>((resolve, reject) => {
      // 'finish' fires once the whole request was handed to the socket; a
      // failure after it means the device may have acted on the request.
      let sent = false;
      const fail = (error: Error): void => reject(Object.assign(error, { [REQUEST_SENT]: sent }));
      const request = mod.request(url.href, requestOptions, (response) => {
        const chunks: Uint8Array[] = [];
        response.on('data', (chunk) => chunks.push(chunk));
        // The headers arrived; a failure now cuts the body short (OAS 8299-8303 for a log file).
        response.on('error', (error) => reject(Object.assign(error, { [REQUEST_SENT]: true, [RESPONSE_STATUS]: response.statusCode ?? 0 })));
        response.on('end', () => resolve(toResponse(response.statusCode ?? 0, response.headers, concat(chunks))));
      });
      request.on('finish', () => {
        sent = true;
      });
      request.on('error', fail);
      request.end(body);
    });
  };
}
