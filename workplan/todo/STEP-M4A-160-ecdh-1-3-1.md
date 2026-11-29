---
id: STEP-M4A-160
title: "ECDH 1.3.1: raw-Z policy 403, full-length Z, hashed outputs, hkdf_args"
milestone: M4A
implements: ["REQ-API-009", "REQ-OPS-010", "REQ-OPS-016", "REQ-TEST-014"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070", "STEP-M4A-100", "STEP-M4A-150"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `crypto.ecdh()` returns the full-length shared secret where the policy or key mode allows it and reports the 403 with a hint otherwise; hashed outputs and the on-device HKDF (`hkdf_args`) are available.

**Notes:**
- `POST /api/crypto/ecdh` [OAS] 6575-6737, schemas 12250-12362: without
  `alg` the raw `Z` only with policy `raw_ecdh_enabled` or an `ECDH_RAW`
  key, else 403 after the agreement [OAS] 474-477, 6590-6599, 6700-6703;
  full-length `Z` (12355-12356); hashed outputs; `hkdf_args` with 1..8
  derivations (12313-12346), `encedo-` prefix refused [OAS] 385-387; peer
  ≤ 70 B.
- `src/api/crypto.ts`: `ecdh` docs and the 403 hint (policy or `ECDH_RAW`,
  from STEP-M4A-100), a new `ecdhHkdf` call or option (REQ-OPS-016; shares
  the HKDF field builders of STEP-M4A-150), `sensitive` replies.
- REQ-TEST-014: the raw branch is read from `system.config()` and asserted
  per leg.
- Unit: bodies, the 403 mapping, `hkdf_args` limits (8, depth, token count).
  Live (integration, both legs): raw ECDH with an `ECDH` key → 403 on `0x0`,
  secret on `0x7`; an `ECDH_RAW` X25519 key's `Z` equals a local Web Crypto
  X25519; an HKDF output equals the local derivation.
- `(M4B)`: REQ-OPS-010, 016 on the physical unit. Size M.

**Definition of done**
- [ ] Raw-Z rule, full `Z`, hashed outputs and `hkdf_args` bound; both policy branches asserted live.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
