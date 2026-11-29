---
id: STEP-M4A-180
title: "PQC 1.3.1: ML-KEM, ML-DSA modes, context and lock, X-Wing encaps/decaps"
milestone: M4A
implements: ["REQ-API-009", "REQ-API-019", "REQ-AUTH-005", "REQ-OPS-011", "REQ-OPS-012", "REQ-OPS-013", "REQ-OPS-014", "REQ-OPS-021", "REQ-OPS-022"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070", "STEP-M4A-100"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** ML-KEM, ML-DSA and X-Wing follow 1.3.1: secrets never land in error objects, ML-DSA takes its modes and a non-empty context, the lock is documented, and `xwingEncaps` / `xwingDecaps` work with a two-value scope set.

**Notes:**
- `POST /api/crypto/pqc/mlkem/encaps` [OAS] 7006-7092 and `/decaps`
  [OAS] 7093-7170 (a tampered ciphertext still gives 200 with another
  secret, 7109-7111; `alg` correct on 1.3.1 — quirk 2 fixed per [C-SDK]);
  `/pqc/xwing/encaps` [OAS] 7171-7255 and `/decaps` 7256-7332 (one token
  holding `keymgmt:use:<kid>` and `keymgmt:use:<ext_kid>`, [OAS] 265-268;
  ciphertext 1120 B, public key 1216 B); `/pqc/mldsa/sign`
  [OAS] 7590-7704 (pure, HashML-DSA-SHA2-*, external mu; a context must be
  non-empty 12726-12732; lock 30 s and seed regeneration 7614-7623);
  `/mldsa/verify` [OAS] 7705-7795 (body; the result is STEP-M4A-030).
- `src/api/crypto.ts`: ML-KEM/X-Wing specs `sensitive: true` (today a
  reply lacking `ct` would carry `ss` in the error, REQ-API-009); decaps
  exposes `alg`; `addPqcContext` refuses an empty context (REQ-API-019);
  `MldsaSignParams.mode`; `xwingEncaps` / `xwingDecaps` with a scope-set
  spec (REQ-AUTH-005, from STEP-M4A-070), `kid` ≠ `extKid`, length checks,
  `XWING_CIPHERTEXT_BYTES`, `XWING_PUBLIC_KEY_BYTES`; timeout docs (the
  30 s default equals the lock).
- Unit: bodies, scope sets, redaction of secrets, length checks. Live
  (integration): ML-KEM768 round trip and a tampered ciphertext; ML-DSA
  pure and `HashML-DSA-SHA256` sign/verify; X-Wing round trip.
- `(M4B)`: the ML-DSA lock and timings, `alg`, key generation times
  (REQ-OPS-011…014, 021, 022). Size L.

**Definition of done**
- [ ] ML-KEM/X-Wing secrets redacted; ML-DSA modes and context rule; X-Wing bound with a two-value scope set.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
