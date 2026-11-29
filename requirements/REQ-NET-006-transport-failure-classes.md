---
id: REQ-NET-006
title: Transport failures classified
status: verified
priority: must
revision: 7
source: start_point G14; user decision 2026-11-29 (M3B cancelled; carried boxes re-labelled or rewritten); ref/api/hem-api-1.3.1.yaml (OAS 47-48 listener start and TLS handshake failure, 52 no-response cases)
depends_on: ["REQ-API-002", "REQ-NET-004", "REQ-NET-005"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#7-transport", "ARCHITECTURE.md#4-public-api--conventions"]
---

# Transport failures classified

A call that fails without an HTTP response SHALL be reported as exactly one
of: timed out, aborted by the caller, or device unreachable.

**Rationale:** A circuit breaker treats an unreachable device differently
from a deliberate cancellation, so the three cases need separate error
classes. On firmware 1.3.1 several device-side refusals arrive without any
HTTP status and therefore land in the unreachable class: a failed TLS
handshake is dropped without a reply [OAS] 48; a malformed request, more
than 32 headers, an oversized header block, the idle and header timeouts
and the DoS protection close the connection without a status [OAS] 52; and
nothing listens on TCP 80 / 443 until the power-up self-test has finished,
for up to about 30 s after a boot [OAS] 47. The expired-certificate case,
carried from M1B to M3B, is a property of the Node.js TLS client, not of
the device; with M3B cancelled it is settled by a unit test against a local
HTTPS server instead (user decision 2026-11-29). Revision 6: citations and
that criterion; the statement is unchanged. Introduced in M1.

**Acceptance criteria:**
- [x] A rejected `fetch` raises `HemUnreachableError` with the original
      error attached as its cause.
- [x] An elapsed time limit raises `HemTimeoutError`; a caller abort raises
      `HemAbortError`.
- [x] When the time limit and a caller abort race, the one that fired first
      decides the error.
- [x] (M1B) what Node's `fetch` reports for a powered-off device, a name
      that does not resolve and an expired certificate is recorded.
      2026-10-07, through the Node transport (REQ-NET-013): a name that does
      not resolve → `HemUnreachableError` with cause `ENOTFOUND`
      (`getaddrinfo ENOTFOUND no-such-host.invalid`); a certificate the
      trust anchors cannot validate → cause
      `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`. An expired certificate was not
      observable: the device's certificate was renewed that day (valid to
      2027-01-05). Powered off, 2026-10-12: `HemUnreachableError` with
      cause `ENETUNREACH` (`connect ENETUNREACH 192.168.7.1:443`) — the
      device is the USB network adapter, so unplugging it removes the route.
      The expired-certificate case needed an expired device certificate
      and was **carried to M3B** (user decision 2026-10-20, at the gate);
      M3B is cancelled, and the case is the unit-test criterion below —
      resolved by decision 2026-11-29: the classification is the TLS
      client's, observable without a device.
- [x] A local HTTPS server presenting an expired certificate whose issuer
      is trusted (`createNodeFetch({ ca })`, both generated in the test)
      makes the call raise `HemUnreachableError`; the cause's error code is
      recorded in the test (expected: an expired-certificate code, not an
      issuer error). — STEP-M4A-260 (2026-11-30):
      `tests/unit/node-transport.node.test.ts` (certificates built in the
      test by `tests/support/x509.ts`, ECDSA P-256): a leaf of the same CA
      that is in its validity period is reached; the leaf that expired a
      day ago raises `HemUnreachableError` (`requestSent: false`) with cause
      code `CERT_HAS_EXPIRED` (Node 24, OpenSSL) — not
      `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`.
