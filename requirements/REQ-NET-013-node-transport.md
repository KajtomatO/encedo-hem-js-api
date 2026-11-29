---
id: REQ-NET-013
title: Node.js transport on node:https, one connection per request
status: verified
priority: must
revision: 5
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
