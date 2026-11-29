---
id: STEP-M4A-170
title: "crypto/random, crypto/kdf, hmac/otp"
milestone: M4A
implements: ["REQ-API-009", "REQ-API-019", "REQ-AUTH-030", "REQ-OPS-017", "REQ-OPS-018", "REQ-OPS-019", "REQ-OPS-020", "REQ-SYS-017"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#52-session-behaviour"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `crypto.random(n)` returns 1..8192 device random bytes with any valid token (none on an uninitialised device); `crypto.kdf()` derives key material from a stored HMAC key by HKDF or SP 800-108; `crypto.otpGenerate()` / `otpVerify()` compute and check HOTP and TOTP codes on the device, the verify failing closed.

**Notes:**
- `GET /api/crypto/random` [OAS] 6872-6935 and `/random/{n}`
  [OAS] 6936-7005 (n 1..8192, 9038-9048; no token on an uninitialised
  device, any valid token once initialised, 392-393, 6886-6889, 6919-6923;
  HTTPS only). `POST /api/crypto/kdf` [OAS] 6739-6871 (schemas
  12364-12417; `info` with `encedo-` refused, 385-387).
  `POST /api/crypto/hmac/otp` [OAS] 5572-5734 (schemas 11808-11886;
  generate and verify; verify answers `verified`).
- `src/api/crypto.ts`: `random` (any-token posture of STEP-M4A-070,
  REQ-AUTH-030; fresh-device mode REQ-SYS-017), `kdf`, `otpGenerate`,
  `otpVerify` (the strict helper of STEP-M4A-030); outputs `sensitive`;
  empty optional binaries refused.
- Unit: bodies, paths, limits, verify outcomes, RFC 4226 / RFC 6238
  vectors computed locally. Live (integration): 32 and 8192 random bytes
  with a cached token of another scope; KDF HKDF output equals the local
  derivation; HOTP vector; TOTP with an explicit `time` generates and
  verifies. Live (disposable): random without a token after a wipe.
- `(M4B)`: REQ-OPS-017…020 on the physical unit (TOTP from the device
  clock after a check-in). Size M.

**Definition of done**
- [ ] `random`, `kdf`, `otpGenerate`, `otpVerify` bound, documented and in the coverage document.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration` and `npm run test:disposable`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
