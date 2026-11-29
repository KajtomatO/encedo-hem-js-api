---
id: STEP-M4A-190
title: "HPKE seal and open"
milestone: M4A
implements: ["REQ-API-009", "REQ-API-019", "REQ-AUTH-005", "REQ-AUTH-030", "REQ-OPS-023", "REQ-OPS-024"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#52-session-behaviour"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070", "STEP-M4A-100"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `crypto.hpkeSeal()` seals to a stored key, a stored key pair with `ext_kid`, or a raw public key, and `crypto.hpkeOpen()` opens with a stored HPKE key, per RFC 9180 as the device implements it.

**Notes:**
- `POST /api/crypto/hpke/seal` [OAS] 7333-7487 (schemas 12541-12653) and
  `/hpke/open` [OAS] 7488-7589 (12655-12701): recipients `kid`,
  `kid` + `ext_kid` (scope set), or `pubkey` (any valid token, role `M`
  refused, [OAS] 252-257); KEM/KDF/AEAD suites; message ≤ 2048 B, info
  ≤ 128 B, aad ≤ 256 B, tag 16 B; keys need mode `HPKE` (STEP-M4A-100).
- `src/api/crypto.ts` (or a new `src/api/hpke.ts`): `hpkeSeal`, `hpkeOpen`,
  exported suite lists and size tables, local checks (one recipient form,
  `kem` with `pubkey` only, lengths, non-empty optionals), reply checks
  (`mode`, `suite`, lengths), open `sensitive`.
- Interop checks use Node's own crypto in the test only — never a runtime
  dependency (REQ-BUILD-002).
- Unit: bodies, scope postures (REQ-AUTH-005, REQ-AUTH-030), checks.
  Live (integration): `DHKEM-X25519` and `MLKEM768` round trips through the
  device; a seal to a raw public key opened by the device key; the status
  for an `ED25519` key pair recorded.
- `(M4B)`: REQ-OPS-023, 024 on the physical unit. Size L.

**Definition of done**
- [ ] Seal and open bound with all three recipient forms and the scope postures.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
