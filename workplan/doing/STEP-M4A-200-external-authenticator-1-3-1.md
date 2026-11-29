---
id: STEP-M4A-200
title: "External authenticator 1.3.1: ext/init, validate, mac, request (ctx binding, scope arrays), token; pairing; simulated authenticator for live tests"
milestone: M4A
implements: ["REQ-API-018", "REQ-API-020", "REQ-AUTH-014", "REQ-AUTH-015", "REQ-AUTH-023", "REQ-AUTH-024", "REQ-AUTH-025", "REQ-AUTH-026", "REQ-AUTH-028", "REQ-AUTH-029", "REQ-KEY-005", "REQ-TEST-006", "REQ-TEST-013"]
traces:
  architecture: ["ARCHITECTURE.md#53-mobile-approval", "ARCHITECTURE.md#5-auth--session", "ARCHITECTURE.md#8-testing-policy"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** Pairing and mobile approval work against 1.3.1 — strict `epk`, scope grammar and arrays, `ctx`/`note` limits in UTF-8 bytes, the `ctx` binding, the 1.3.1 status meanings — and a simulated authenticator in the test support runs the whole cycle unattended on the virtual HEM.

**Notes:**
- `POST /api/auth/ext/init` [OAS] 1058-1132; `/ext/validate`
  [OAS] 1133-1232 (already paired 409, store failed 406, a 400 can follow
  the store for a low-order `epk` claim 1152-1156); `/ext/mac`
  [OAS] 1233-1297 (low-order `epk` 500, 1294); `/ext/request`
  [OAS] 1298-1403 (scope grammar and arrays, strict base64 `epk`,
  `ctx`/`note` counted in UTF-8 bytes 9345, `ctx` binding 413-414,
  1318-1323); `/ext/token` [OAS] 1404-1538 (`ctx` bound into the `jti` MAC
  1432-1438; a mismatch is 401 and the nonce is not consumed); sealed
  scopes [OAS] 1337-1342, 9970-9988; pairing records carry `EXTAID<pid>`
  [OAS] 1337, 9974.
- `src/api/auth.ts`, `src/api/auth-api.ts`, `src/auth/approval.ts`,
  `src/auth/pairing.ts`, `src/relay/approval.ts`, `src/relay/pairing.ts`,
  `src/client.ts`: strict `epk` (REQ-API-018), byte limits (REQ-API-020),
  grammar and set acceptance (REQ-AUTH-028, 029), error texts per status.
- Simulated authenticator `tests/support/sim-authenticator.ts`
  (REQ-TEST-013; Web Crypto X25519, HMAC-SHA256, AES-128-CBC): own keys per
  run; builds the `ext/validate` reply and checks the confirmation; opens
  the `authreq` and builds the `authreply` echoing `ctx`; a reject path;
  plugged in through the library's pairing and approval relay interfaces.
  An `authreq` captured from the virtual HEM (with `ctx`, `note`, a
  two-value scope) is committed as a fixture.
- REQ-TEST-006: the pairing carries an `EHEMTEST` label and its record is
  deleted in teardown, pass or fail.
- Unit: seal/open round trip and tamper cases; fixture decrypts offline;
  library request shapes. Live (integration): pair through the simulated
  relay → approval login with a `ctx` → one call with the token → reject
  path → pairing removed. While the pairing record exists, its type string
  parses with no unknown token (REQ-KEY-005, the box STEP-M4A-100 left open:
  the fresh module has no pairing record).
- `(M4B)`: the real phone and broker — whether the Encedo app echoes `ctx`,
  what it shows for a set (REQ-AUTH-014, 015, 024, 026, 029). Size L.

**Definition of done**
- [ ] 1.3.1 rules in the five calls and the pairing/approval engines; error texts per status.
- [ ] Simulated authenticator with fixture and tamper tests; the unattended cycle runs live.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
