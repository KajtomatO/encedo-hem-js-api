---
id: REQ-NET-001
title: Caller-supplied fetch implementation
status: verified
priority: must
revision: 8
source: start_point G6; user decision 2026-10-07 (Node.js fallback, REQ-NET-013); user decision 2026-11-29 (standing approval; the Node.js transport kept on firmware 1.3.1); ref/api/hem-api-1.3.1.yaml (OAS 51, 298-319, 425-428)
depends_on: []
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#7-transport"]
---

# Caller-supplied fetch implementation

The client SHALL send every device request through a `fetch` implementation
supplied by the caller, falling back, when none is supplied, to the
library's own Node.js transport (REQ-NET-013) on Node.js and to the global
`fetch` elsewhere.

**Rationale:** TLS trust for the device certificate, proxies and test
doubles all live in the HTTP layer. Letting the caller pass `fetch` puts
them under the caller's control without the library growing options for
each. Amended 2026-10-07: on Node.js the fallback is not the global `fetch`,
which could not drive firmware 1.2.2 (ARCHITECTURE.md §6 quirk 18), but the
Node.js transport; a supplied `fetch` is still used for everything.
Revision 8 (firmware 1.3.1): firmware 1.3.1 matches header names
case-insensitively and honours keep-alive [OAS] 51, 298-319, 425-428, so
quirks 18 and 19 are gone and the global `fetch` would work on Node.js too.
The fallback stays the Node.js transport all the same — a decision taken
under user decision 2026-11-29 (standing approval), recorded in REQ-NET-013:
it keeps one connection per request and is the same code as the
custom-trust `createNodeFetch` the README documents (REQ-NET-012). The
statement and the criteria are unchanged. Introduced in M1.

**Acceptance criteria:**
- [x] With a supplied `fetch`, the global `fetch` is never called (the test
      replaces the global with one that throws), and neither is the Node.js
      transport.
- [x] Without one, the global `fetch` is used in a browser, and the Node.js
      transport on Node.js — where the global `fetch` is then never called.
- [x] The supplied function is called with the standard `(url, init)`
      arguments only.
- [x] Outside Node.js, if no `fetch` is supplied and none exists globally,
      construction throws `HemUnsupportedError`; on Node.js the built-in
      transport needs no global `fetch`.
- [x] (M1B) a caller-supplied `fetch` with custom TLS trust reaches the
      device — 2026-10-07: `createNodeFetch({ ca: <Node's bundled roots> })`
      and `createNodeFetch({ servername: 'my.ence.do' })` (by IP) both
      answered; a single unrelated root as `ca` failed with
      `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`, so the option is honoured.
