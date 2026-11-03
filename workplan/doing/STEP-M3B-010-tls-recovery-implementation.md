---
id: STEP-M3B-010
title: TLS recovery: relay, operation and unit tests (no device)
milestone: M3B
implements: ["REQ-SYS-032"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#3-component-overview"]
depends_on: []
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `client.system.recoverTls()` and a replaceable `TlsRecoveryRelay` (default: the Encedo provisioning endpoint) exist with unit tests, so a device wiped by the cycle can be brought back to HTTPS.

**Notes:**
- Relay in `src/relay/tls-recovery.ts`: `obtainBundle(genuine, options?)`
  → the JSON object the cloud returns, verbatim; default
  `EncedoTlsRecoveryRelay` posts `{genuine}` to
  `https://api.encedo.com/domain/register/my` with its own `fetch`
  (never the device `fetch`; TLS always verified) [C-SDK]; a reply that
  is not a JSON object with a `crt` string is `HemRelayError`. Client
  option `tlsRecoveryRelay` (`null` disables).
- Operation `system.recoverTls()`: `system.attestation()` → relay →
  `POST /api/system/config` with `{tls: <bundle verbatim>}` (scope
  `system:config`, fresh-optional like the other config writes) →
  `{ rebootRequired }`. No reboot by itself. Works on an `http:` client.
  The bundle bypasses `importTls`'s field checks on purpose: it must reach
  the device byte for byte (its `key` is encrypted to the secure element).
- Unit tests with in-memory fakes: the `tls` value the device received
  equals the relay's reply, field for field and in order; relay statuses
  and malformed replies; no bearer on the cloud call; conformance entry;
  operation-docs; surface additions only.
- This is implementation work inside a B part, as STEP-M2B-075 was (user
  decision 2026-11-03); no device is touched.

**Definition of done**
- [ ] Relay interface, default relay, client option; `HemRelayError` on a bad reply.
- [ ] `system.recoverTls` sends the bundle verbatim and reports `rebootRequired`; works over `http:`.
- [ ] Unit tests (Node 24 and the browser run); TSDoc with scope and `Introduced in M3.`; `implements:`/`verifies:` tags; the non-`(M3B)` boxes of REQ-SYS-032 ticked.
- [ ] `npm run surface:update` adds entries only; `npm run check` passes.
