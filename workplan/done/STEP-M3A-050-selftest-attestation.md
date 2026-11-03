---
id: STEP-M3A-050
title: Self-test, attestation material, attestation-certificate write
milestone: M3A
implements: ["REQ-SYS-027", "REQ-SYS-018", "REQ-SYS-019"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M3A-010"]
evidence:
  commits: ["d21edb4"]
  tests: ["verifies: REQ-SYS-027 (tests/unit/system-selftest-attestation.test.ts, tests/unit/conformance.test.ts)", "verifies: REQ-SYS-018 (tests/unit/system-selftest-attestation.test.ts, tests/unit/conformance.test.ts)", "verifies: REQ-SYS-019 (tests/unit/system-selftest-attestation.test.ts, tests/unit/conformance.test.ts)"]
  notes: "npm run check on 2026-11-03: 105 files, 2361 tests passed in Node v24.21.0 and headless Chromium (2293 before). Surface snapshot: 27 additions, nothing changed (SelftestResult, RepositoryStats, AttestationMaterial, AttestationCertificate and their fields; SystemApi.selftest/attestation/writeAttestationCertificate). Self-test and attestation use scope system:config (the device accepts any) and are fresh-optional; attestation and the certificate write are mass-storage only (404 → HemUnsupportedError) and their TSDoc says so; the certificate write has no scope and never carries a bearer. The 500 body text of attestation comes through the existing error mapping (bodyText). The (M3B) boxes stay open."
reopened: []
cancelled: null
---

**Goal:** `client.system.selftest()`, `client.system.attestation()` and the dedicated `client.system.writeAttestationCertificate()` exist with their documented scopes, hardware notes and error mappings.

**Notes:**
- Self-test: `GET /api/system/selftest`; any token is accepted, the
  library uses `system:config`; fresh-optional. Result: `fls_state`,
  `selftest_ts`, `repo_stats` (`total`, `deleted`, `invalid`,
  `fragmented`, `freeslots`) required; `last_selftest_ts`,
  `last_fls_state`, `last_entropytest_ts`, `last_kat_ts`, `kat_busy`,
  `se_state` when present [YAML]. It takes about 5 s on the device
  [C-SDK]; the default 30 s limit covers it — say so in the TSDoc.
- Attestation: `GET /api/system/config/attestation`, mass-storage only
  (404 → `HemUnsupportedError`), fresh-optional, any token (library:
  `system:config`). Result `genuine` required; `csr`, `key` (bytes),
  `crt` (bytes) when present. A 500 may carry a short non-JSON body
  (`atecc_1`…`atecc_4`) under a JSON content type: `HemDeviceError` with
  the body text available, as REQ-API-003 already provides.
- Certificate write: `POST /api/system/config/provisioning` with
  `{ genuine, crt }` (`crt` bytes, sent base64), never a token, mass-storage
  only; 403 (device already initialised) → `HemForbiddenError`; 406
  (already provisioned, key mismatch, write failure) →
  `HemOperationFailedError` naming the three causes; never repeated
  automatically; a dedicated method (REQ-API-012).
- Mass-storage note in the TSDoc of the two flagged operations
  (REQ-API-011 docs check).

**Definition of done**
- [x] Self-test: scope, fresh-optional, required and optional fields.
- [x] Attestation: mass-storage flag, fields as bytes, 500 body text.
- [x] Certificate write: body, no `Authorization`, 403/406 mappings, no
      retry.
- [x] Each operation has unit tests asserting method, path, headers, body
      and response mapping (Node 24 and the browser run), and TSDoc stating
      scope and milestone (`Introduced in M3.`).
- [x] `implements:` and `verifies:` tags exist for the REQs above; the
      non-`(M3B)` acceptance boxes this step closes are ticked in the REQ
      files (revision bumped).
- [x] `npm run surface:update` adds entries only; `npm run check` passes.
