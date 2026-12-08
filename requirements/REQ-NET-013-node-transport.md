---
id: REQ-NET-013
title: Node.js transport on node:https, one connection per request
status: verified
priority: must
revision: 6
source: device finding 2026-10-07 (STEP-M1B-030; firmware 1.2.2 matched header names case-sensitively); user decision 2026-10-07 (the library handles it itself); user decision 2026-11-29 (standing approval; the node:https device transport kept on firmware 1.3.1 — a decision taken by Claude under that approval); ref/api/hem-api-1.3.1.yaml (OAS 45-46 workers, 51 header names, 52 idle close, 298-319 keep-alive, 425-428 changes); https://github.com/KajtomatO/encedo-hem-c-api (one connection per request kept on 1.3.1); https://github.com/encedo/hem-sdk-js (same approach in Encedo's SDK)
depends_on: ["REQ-NET-001", "REQ-NET-009"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#7-transport", "ARCHITECTURE.md#1-decisions-fixed"]
---

# Node.js transport on node:https, one connection per request

On Node.js, when no `fetch` is supplied, the client SHALL send device
requests through `node:https` with `Content-Length` spelled in that exact
case, one connection per request.

**Rationale:** The transport was forced by firmware 1.2.2, which matched
header names case-sensitively (ARCHITECTURE.md §6 quirk 18): a request
whose `Content-Length` arrived as `content-length` was answered with 411,
and Node's built-in `fetch` (undici) always writes that header in lowercase,
so every request with a body failed from Node. Encedo's own JavaScript SDK
took the same way out. Firmware 1.3.1 matches header names
case-insensitively and honours keep-alive [OAS] 51, 298-319, 425-428, so
quirks 18 and 19 are gone and nothing in the device forces this transport
any more. It is kept by a decision taken under user decision 2026-11-29
(standing approval):
- it is the same code as `createNodeFetch`, the documented custom-trust
  path (REQ-NET-012), so the default and the custom-CA case behave alike;
- it reports whether a request was sent before a connection dropped, which
  the restart operations rely on (REQ-API-013);
- one connection per request stays correct: requests are serialised anyway
  (REQ-NET-007), the device has only 3 HTTPS workers [OAS] 45-46, and an
  idle kept-alive socket would hold one of them until the device closes it
  after 2 s [OAS] 52. The device keeps a connection open only when the
  request asked for it with `Connection: keep-alive` [OAS] 298-302; this
  transport never reuses a connection, whatever the device would allow.
  The C client keeps one connection per request on 1.3.1 as well [C-SDK].

The exact `Content-Length` spelling is now harmless rather than needed, and
stays so the existing checks keep their meaning. Revision 5: rationale and
title only (was "Node.js transport that spells header names as the device
requires"); the statement and the criteria are unchanged. Introduced in M1B.

Physical unit, STEP-M4B-010 (attended runs 2026-12-07, without the
header-block probes, and 2026-12-08,
`tests/attended/short-gaps-m4.test.ts`, gap-http; raw HTTPS connections, no
login; the reference: [OAS] 46, 48, 50-52, 58-59, 100, 120, 134-135,
298-319, 425-428): two requests with `Connection: keep-alive` on one
connection were both answered 200 with `Connection: keep-alive`; a request
without a `Connection` header got 200 with `Connection: close` and the
device closed (about 14 ms); a 404 kept the connection; mixed-case header
names were honoured, and a POST with a lower-case `content-length` got 404,
not 411; an `HTTP/1.0` request line was answered `HTTP/1.1 200`; an
`HTTP/2.0` request line, a line that is not HTTP and a header line without a
colon got no byte (closed in 7-19 ms); an unknown method 405 with close and
no `X-Request-ID` echo; 32 headers 200, 33 headers no byte (closed, about 48
ms); an idle connection closed by the device after about 2 s; a header block
of about 8 KB (under the 11680-byte HTTPS buffer) 200, one of about 12 KB no
byte (closed after 14 ms), with no restart and `fls_state` 0 afterwards; TLS
1.2 only refused (alert `protocol_version`), `TLS_AES_256_GCM_SHA384` and
`TLS_CHACHA20_POLY1305_SHA256` TLSv1.3, `TLS_AES_128_GCM_SHA256` only
refused (alert `handshake_failure`), ALPN `http/1.1` offered and none
selected. Revision 6: this record only; the statement and the criteria are
unchanged.

**Acceptance criteria:**
- [x] On Node.js without a supplied `fetch`, a request with a body arrives at
      a local server with `Content-Length`, `Content-Type` and
      `Authorization` spelled exactly so, and without `transfer-encoding`.
- [x] Each request uses a new connection.
- [x] The time limit and cancellation (REQ-NET-004, REQ-NET-005) apply to
      this transport; a connection failure maps to `HemUnreachableError`;
      redirects are not followed.
- [x] A status outside 200–599 is passed through unchanged (§6 quirk 3).
- [x] `createNodeFetch({ ca, servername, rejectUnauthorized })` is exported:
      the same transport with custom TLS trust, for passing as `fetch`; it
      throws `HemUnsupportedError` outside Node.js.
- [x] A caller-supplied `fetch` is used for every request, as before.
- [x] The browser run of the unit suite loads nothing from `node:` (the
      dynamic imports stay unexecuted; the Chromium run passes).
- [x] (M1B) a login — a POST — succeeds on Node.js against the device
      through the default transport — 2026-10-07: the integration run's
      sweep logged in on a cold-booted device (clock unset → one automatic
      check-in, then the proof accepted) and listed the keys; a second run
      with the clock set logged in directly. Firmware 1.2.2 history.
