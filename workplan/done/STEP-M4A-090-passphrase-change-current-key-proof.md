---
id: STEP-M4A-090
title: "Passphrase (user key) change with the current-key proof"
milestone: M4A
implements: ["REQ-API-009", "REQ-SYS-013"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: ["44916f2", "4293b3e", "b9170f7", "4f71010", "77497e0", "a2377c1", "dc58ba7"]
  tests: ["tests/unit/passphrase-change.test.ts", "tests/unit/passphrase-change-docs.node.test.ts", "tests/unit/wipe-passphrase.test.ts", "tests/unit/conformance.test.ts", "tests/disposable/25-passphrase-change.test.ts"]
  notes: "Final (after review, 2026-11-29): the review found that raising the first 401 on the write with no repeat departed from the REQ-AUTH-008 statement (one repeat after a 401), and the unit test tagged REQ-AUTH-008 asserted the opposite. Fixed in dc58ba7: the device checks the token before the handler (OAS 2237-2240), so a 401 leaves the nonce unspent and the call now runs the whole attempt once more (a new login, a new configuration read with a new nonce and spk, a new proof; the new key is reused when the eid is the same); a second 401 raises HemUnauthenticatedError with no third attempt; the refused request itself is never re-sent (OperationSpec.singleUse / withToken repeat flag kept). Unit tests: 401 then 200 resolves (read, write, read, write; two logins; two distinct nonces), two 401s raise with no third attempt, master-role 401 re-run keeps the credential; TSDoc, README, CHANGELOG, migration notes and the STEP-M4A-290 review-list entry updated. npm run check after dc58ba7: 144 files, 4088 tests passed (2 skipped, as before) in Node v24.21.0 and headless Chromium; surface snapshot unchanged. Live re-run after the fix: EHEM_PLAYGROUND_SOURCE=<local clone> npm run live:local -- --policy both, run 20261129T081435Z, pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), fwv 1.3.1-sim, https://test.localhost:18443, Compose project hem-js: PASSED on both legs (none, all) — integration 17 files, 71 passed (10 todo), disposable 5 files, 14 passed, leak check clean. Before review: npm run check (after commit 77497e0): 144 files, 4084 tests passed (2 skipped, as before) in Node v24 and headless Chromium. Live: EHEM_PLAYGROUND_SOURCE=<local clone> npm run live:local -- --policy both, run 20261129T075521Z, hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), fwv 'Encedo nGINE FW v1.3.1-sim', https://test.localhost:18443: PASSED on both legs (none, all) — integration 17 files, 71 passed (10 todo of later steps), disposable 5 files, 14 passed, leak check clean. tests/disposable/25-passphrase-change.test.ts: user change forward (64-byte proof, ~230 ms) and back, new client logs in with the new passphrase, old one 401; a stale session (another client changed the key) gets 400 HemBadRequestError and the key stays; master recovery (32-byte proof) keeps the master token. The first run (20261129T074246Z) failed on one assertion only: the simulator's refused-proof 400 has no body, the reference says {\"updated\":false} (OAS 2464-2466) — recorded as difference row D-17 (open), the live test accepts either body and records it; the body stays unit-tested. Decisions (on the STEP-M4A-290 review list): the proof form follows the sub of the system:config token (login before the read); no role -> HemProtocolError, external authenticator -> HemUnsupportedError, user role without a passphrase-derived key -> HemUnsupportedError, all before the read; a master session keeps its credential and its tokens; no repeat after a 401 on the write (Session.withToken repeat flag, OperationSpec.singleUse), the 401 raised with 'call again' (changed in review, see above); 200 updated:false resolves; no nonce length check in the library. Also: hmacSha256 now zeroes its key copy; the conformance fixture's config eid is the login vector's eid; the user-role vector was computed with node:crypto alone (5prgLyTO...). Surface snapshot unchanged (npm run surface:update: no diff); changed outcomes listed in docs/MIGRATION-1.0.md (development-branch call). No itLater todo named this step. REQ-SYS-013 rev 6 (5 boxes ticked, the (M4B) box open), REQ-API-009 rev 7 (box 5 ticked). Trace matrix regenerated after the done commit."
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
- [x] User and master proofs computed per [OAS]; failure mapped; credential swap and cache drop tested.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live tests pass against a fresh local virtual HEM (`npm run test:integration` and `npm run test:disposable`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [x] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
