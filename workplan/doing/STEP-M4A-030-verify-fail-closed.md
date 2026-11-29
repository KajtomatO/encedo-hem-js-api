---
id: STEP-M4A-030
title: "Verify calls fail closed on the verified field (HMAC, ExDSA, ML-DSA; ML-DSA 409 lock is an error)"
milestone: M4A
implements: ["REQ-OPS-004", "REQ-OPS-005", "REQ-OPS-007", "REQ-OPS-014", "REQ-OPS-020"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-010"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `hmacVerify`, `verify` and `mldsaVerify` return `true` only for a 200 whose body carries `verified: true`; `verified: false` gives `false`; any other body, and every non-200 including the ML-DSA lock 409, raises — no path turns an error or an unreadable reply into `true`.

**Notes:**
- Safety first among the code steps: on 1.3.1 a failed verification is
  200 `{"verified": false}` and "clients must read the field" [OAS] 339;
  today `mldsaVerify` returns `true` for every 200 and the HMAC/ExDSA
  calls treat 406 as invalid.
- Endpoints: `POST /api/crypto/hmac/verify` [OAS] 5437-5571 (5443-5447),
  `POST /api/crypto/exdsa/verify` [OAS] 5864-5987 (5870-5874),
  `POST /api/crypto/pqc/mldsa/verify` [OAS] 7705-7795 (7722-7728); ML-DSA
  lock (30 s) answers 409 [OAS] 502.
- `src/api/verify.ts`: one helper reading `verified` strictly (boolean
  only; missing, `null`, `"true"` → `HemProtocolError`), used again by OTP
  verify (REQ-OPS-020, STEP-M4A-170). `src/api/crypto.ts`: the three specs
  lose `emptyResponse`, gain `required: ['verified']`; `isMldsaInvalid` and
  the 406 → `false` rule go; 406 raises `HemOperationFailedError`, 409
  `HemDeviceStateError`, 400/404/413/500 their classes.
- Migration note: an invalid signature or MAC is no longer a 406 outcome.
- Unit: true / false / missing / wrong type / non-200 vectors per call; a
  conformance entry per spec. Live (from the STEP-M4A-060 baseline on):
  valid and tampered cases in `tests/integration/crypto.test.ts`,
  `signatures.test.ts`, `pqc.test.ts`.
- Not on the simulator: the ML-DSA lock ([C-SDK]: the simulator has none) —
  REQ-OPS-013/014 `(M4B)`. Size M.

**Definition of done**
- [ ] The verify helper fails closed; no verify spec has `emptyResponse`.
- [ ] Unit vectors for every outcome of the three calls, incl. the 409 lock.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests written for this step pass against a fresh local virtual HEM in the baseline run of STEP-M4A-060 (the harness does not exist yet), and in every later live run.
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
