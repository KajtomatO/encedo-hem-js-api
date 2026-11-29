---
id: STEP-M4A-090
title: "Passphrase (user key) change with the current-key proof"
milestone: M4A
implements: ["REQ-API-009", "REQ-SYS-013"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `auth.changePassphrase()` rotates the user key of a 1.3.1 device: with a user token the proof covers the new and the current key, the device accepts it, and a login with the new passphrase works; no passphrase reaches an error or log.

**Notes:**
- `POST /api/system/config` `userkey` change [OAS] 2155-2556: with a `U`
  token the `userkey_hmac` key is X25519(new, spk) ‖ X25519(current, spk),
  64 B; with an `M` token 32 B [OAS] 490-496, 2247-2255, 10619-10627; a
  failed proof is 400 `{"updated":false}` and the key is unchanged; the
  config nonce is single use, 15 min [OAS] 2057-2058. Today the library
  sends only the new half, so every user-role change is refused.
- `src/api/auth-api.ts` (`changePassphrase`), `src/auth/session.ts` and
  `src/auth/login.ts` (the held credential swaps after success; the token
  cache is emptied); REQ-API-009: both passphrases stay out of errors,
  `toString()` and logs (unit test greps error text).
- Unit: proof bytes against a fake device built from the [OAS] formula,
  `U` and `M` roles, 400 and nonce reuse.
- Live (disposable, since it changes the credential the run uses): change
  forward, log in with the new passphrase, change back, log in again.
- `(M4B)`: the rotation on the physical unit (REQ-SYS-013). Size M.

**Definition of done**
- [ ] User and master proofs computed per [OAS]; failure mapped; credential swap and cache drop tested.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration` and `npm run test:disposable`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
