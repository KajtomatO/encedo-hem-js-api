---
id: STEP-M3B-010
title: TLS recovery: relay, operation and unit tests (no device)
milestone: M3B
implements: ["REQ-SYS-032"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#3-component-overview"]
depends_on: []
evidence:
  commits: ["17c4fa8"]
  tests: ["verifies: REQ-SYS-032 (tests/unit/tls-recovery.test.ts, tests/unit/conformance.test.ts)"]
  notes: "npm run check on 2026-11-03: 127 files, 2864 tests passed in Node v24.21.0 and headless Chromium (2828 at the M3A gate). Surface snapshot: 14 additions, nothing changed (TlsRecoveryRelay, EncedoTlsRecoveryRelay and its options, ENCEDO_TLS_REGISTER_URL, TlsBundleObject, HemClientOptions.tlsRecoveryRelay, SystemApi.recoverTls). The operation reuses the attestation binding and a config-write description (SYSTEM_TLS_RECOVER, fresh-optional) whose body is {tls: <bundle>} with the relay's object untouched; a unit test compares the request text with JSON.stringify of the bundle, extra fields included. The conformance client now carries a fake TLS-recovery relay, and its fresh-device case answers the status probe twice (recovery asks twice). The cycle script gained phase F: recovery, reboot and an HTTPS probe, as hem-tool's recovery does. README and CHANGELOG mention the call. The (M3B) box is STEP-M3B-020's."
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
- [x] Relay interface, default relay, client option; `HemRelayError` on a bad reply.
- [x] `system.recoverTls` sends the bundle verbatim and reports `rebootRequired`; works over `http:`.
- [x] Unit tests (Node 24 and the browser run); TSDoc with scope and `Introduced in M3.`; `implements:`/`verifies:` tags; the non-`(M3B)` boxes of REQ-SYS-032 ticked.
- [x] `npm run surface:update` adds entries only; `npm run check` passes.
