---
id: STEP-M4A-070
title: "Scopes and session 1.3.1: scope grammar, scope sets in eJWT, cache and prefetch, any-valid-token posture, lifetime cap, uptime-clock challenge, RTC rules"
milestone: M4A
implements: ["REQ-API-007", "REQ-AUTH-002", "REQ-AUTH-004", "REQ-AUTH-005", "REQ-AUTH-006", "REQ-AUTH-007", "REQ-AUTH-008", "REQ-AUTH-009", "REQ-AUTH-010", "REQ-AUTH-011", "REQ-AUTH-012", "REQ-AUTH-013", "REQ-AUTH-027", "REQ-AUTH-028", "REQ-AUTH-029", "REQ-AUTH-030", "REQ-SYS-037"]
traces:
  architecture: ["ARCHITECTURE.md#5-auth--session", "ARCHITECTURE.md#51-passphrase-login", "ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M4A-060"]
evidence:
  commits: ["8dc191c", "c1b8aba", "77ba389", "059e980", "c3fc2e4", "47a4f23", "b64a2a1"]
  tests: ["verifies: REQ-AUTH-028 (tests/unit/scope.test.ts, tests/unit/scope-sets.test.ts, tests/unit/approval-calls.test.ts, tests/unit/conformance.test.ts, tests/integration/scopes.test.ts)", "verifies: REQ-AUTH-029 (tests/unit/scope.test.ts, tests/unit/scope-sets.test.ts, tests/unit/approval-calls.test.ts, tests/integration/scopes.test.ts)", "verifies: REQ-AUTH-004 (tests/unit/scope-sets.test.ts, tests/unit/approval-calls.test.ts, tests/integration/scopes.test.ts)", "verifies: REQ-AUTH-005 (tests/unit/scope-sets.test.ts, tests/integration/scopes.test.ts)", "verifies: REQ-AUTH-006 (tests/unit/scope-sets.test.ts, tests/integration/login-session.test.ts, tests/integration/scopes.test.ts)", "verifies: REQ-AUTH-007 (tests/unit/scope-sets.test.ts)", "verifies: REQ-AUTH-008 (tests/unit/scope-sets.test.ts, tests/disposable/30-reboot.test.ts)", "verifies: REQ-AUTH-009 (tests/unit/scope-sets.test.ts, tests/disposable/30-reboot.test.ts)", "verifies: REQ-AUTH-013 (tests/unit/scope-sets.test.ts)", "verifies: REQ-AUTH-027 (tests/unit/scope-sets.test.ts, tests/unit/auth-login.test.ts, tests/integration/scopes.test.ts)", "verifies: REQ-AUTH-030 (tests/unit/scope-sets.test.ts, tests/integration/scopes.test.ts, tests/disposable/30-reboot.test.ts)", "verifies: REQ-SYS-037 (tests/unit/scope-sets.test.ts: any-token core and per-invocation tlsOnly; tests/integration/scopes.test.ts)", "verifies: REQ-API-007 (tests/unit/doc-check.test.ts, tests/unit/operation-docs.node.test.ts)", "verifies: REQ-AUTH-002 (tests/unit/scope-sets.test.ts: the one-value vector byte for byte; record-only, unchanged)"]
  notes: "Final (after review, 2026-11-29): npm run check after the fix commits 47a4f23 and b64a2a1: 140 files, 3827 tests passed (2 skipped) in Node v24.21.0 and headless Chromium. Live re-run after the fix: run 20261129T062121Z, hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), fwv \"Encedo nGINE FW v1.3.1-sim\", PASSED on both legs (none, all): integration 16 files, 65 passed, 10 todo; disposable 4 files, 10 passed; leak check clean; tear-down clean; 166 s / 165 s. New finding on both legs: a client holding keymgmt:list and keymgmt:search tokens from before the API reboot ran an any-token call (GET /api/crypto/random/16, test-local spec) with exactly one new proof and no check-in.\n\nReview fixes: (1) a 401 retry no longer serves from the cache. A 401 on an unexpired token means the per-boot session key changed (OAS 216-221), so every token cached before it is dead too; withAnyToken retried with the next cached token and failed after a reboot whenever two or more tokens were cached, and withToken could pick an older cached superset. Both now obtain a new token for the rejected entry's set (Session.#renew, joining an in-flight acquisition), as REQ-AUTH-008 says. REQ-AUTH-030 rev 3 rewords its 401 bullet and box 4; new unit tests with tokens killed by a simulated reboot (tests/unit/scope-sets.test.ts) and the any-token case in tests/disposable/30-reboot.test.ts. (2) REQ-AUTH-006 rev 7: the live-box evidence now cites tests/integration/login-session.test.ts for the 43 200 s client login. No public-surface change (0.2.1 already re-acquired after a 401).\n\nFirst pass: npm run check on 2026-11-29 after the last code commit (8dc191c) and the REQ commit (059e980): 140 files, 3821 tests passed (2 skipped, as before) in Node v24.21.0 and headless Chromium (baseline before the step: 136 files, 3741).\n\nLive: EHEM_PLAYGROUND_SOURCE=<local clone> npm run live:local -- --policy both, run 20261129T055827Z, hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), fwv \"Encedo nGINE FW v1.3.1-sim\", PASSED: per leg (none, all) integration 16 files, 65 passed, 10 todo; disposable 4 files, 10 passed; leak check clean; tear-down clean; 163 s / 164 s. Findings, identical on both legs: a login for [\"keymgmt:list\",\"keymgmt:search\"] was issued a token whose scope claim is that array, and one bearer served keys.list and keys.search (one proof); keys/list with a keymgmt:search token -> 403 (exact match); GET /api/crypto/random/16 through a test-local ANY_TOKEN spec reused the keymgmt:list token of the preceding keys.list (no second proof); raw logins with storage:disk2 and a nine-value array -> 400 each; a raw login for 86 400 s was issued 43 200 s; 43 200 s through the client issued 43 200 s; the default lifetime exp - iat = 28 800; after the API reboot the module reported clockSet false, the first login ran one check-in, and a client logged in before the reboot made exactly one new proof and no check-in. No new difference from the contract (D-02 already records the reboot clock).\n\nDecisions (standing approval, also on the STEP-M4A-290 review list): (1) no separate auth.prefetch: auth.login(scopes) with a set is the prefetch, as REQ-AUTH-027 rev 3 says, although the step notes named prefetch(scopes); (2) SessionInfo.scope and PendingApproval.scope are Scope (the scope as asked for), the new SessionInfo.scopes is the serving token's whole set; (3) the operation-docs check accepts 'none', 'any valid token' and backticked values joined by ' and ' (set) or ', ' with ' for `<v>`' (path variants), each with an optional parenthetical note; (4) an any-token operation that is also a fresh-device operation probes the initialisation state when nothing is cached, before the keymgmt:list login; (5) scope values are quoted in validation messages (not secrets). Library-chosen scopes are checked in invokeRaw before the probe and the login; the session checks again (pure). Per-invocation tlsOnly (Invocation.tlsOnly) is in the core for STEP-M4A-230. PassphraseLogin.acquire also takes a single string (unit tests use it); the session passes checked arrays.\n\nNot closed here: REQ-API-007 box 5 (M4 milestone wording, STEP-M4A-270); REQ-AUTH-005 boxes 1, 3 and live (the 1.3.1 operation table, X-Wing / HPKE sets: STEP-M4A-180/190); REQ-AUTH-030 box 5 (the four operations in the scope table) and its live crypto.random box (the binding comes with STEP-M4A-170; the core posture was shown live through a test-local spec); REQ-SYS-037 (the attestation-token call, STEP-M4A-230); the (M4B) boxes of REQ-AUTH-006, 009, 029. Record-only REQ-AUTH-002, 007, 011, 012, 013 keep their behaviour; their unit tests pass unchanged and their live tests (login-session, reauth via the reboot) passed on both legs. No itLater todo named this step."
reopened: []
cancelled: null
---

**Goal:** Every requested scope is checked against the 1.3.1 grammar before any request; one login can acquire a scope set that serves calls for each of its values; operations that accept any valid token use one; the token lifetime is capped at 12 h; an uptime-clock challenge is never taken as drift evidence.

**Notes:**
- Scopes: one value or an array of 1..8, no duplicates, at most one
  `storage:*`, each ≤ 44 chars from the fixed grammar, matched exactly
  [OAS] 244-287, 409-410, 9199-9226 — a bad scope costs a padded,
  failure-counted 400 [OAS] 734-739, 812-817. Any-valid-token operations
  (random, HPKE seal to a public key, attestation without `kid`)
  [OAS] 252-257. Claims [OAS] 224-243, 9292-9380. Lifetime: default 5 min
  without `exp`, cap 12 h [OAS] 231, 484-489, 9474-9485. Login challenge
  and proof [OAS] 632-850. Before the RTC is set (and `trusted_ts` off) the
  challenge `exp` is uptime + 60, and every such login sets the RTC from
  `iat` [OAS] 741-751, 9387-9390.
- Files: scope grammar (`src/codec/validate.ts` or `src/auth/scope.ts`:
  14 fixed names, `keymgmt:use:<32 hex>`, `storage:disk<0|1>[:ro|:rw]`, x509
  refused); `src/auth/ejwt.ts` (`scope` string or array, REQ-AUTH-002
  vector); `src/auth/session.ts` (set-keyed cache, a lookup served by any
  unexpired set containing the value, `anyCached()`, `SessionInfo.scopes`,
  set-aware forget / 401 retry / single flight, a finite fallback expiry
  of now + 300 s for a token whose `exp` cannot be read);
  `src/auth/login.ts` (lifetime ≤ 43 200 s); `src/auth/recovery.ts`
  (`showsDrift`: a challenge `exp` below 1 631 050 000 is no evidence, as
  [C-SDK]); `src/api/core.ts` (`OperationSpec.scope: string | readonly
  string[] | 'any' | null`, per-invocation `tlsOnly` for STEP-M4A-230, the
  any-token posture in `invokeRaw`: a cached token, else a login with one
  cheap scope — the choice recorded in REQ-AUTH-030 —, else none on an
  uninitialised device); `src/api/auth-api.ts` (`login(scope | scopes)`,
  `prefetch(scopes)`); `src/client.ts` (lifetime docs).
- REQ-API-007: the TSDoc `Token scope:` line form for sets and "any valid
  token"; the operation-docs test reads it. REQ-SYS-037: the any-token core
  that the attestation token (STEP-M4A-230) uses.
- Record-only REQs (AUTH-002, 007, 011, 012, 013) keep their behaviour; their
  live criteria are re-run on the virtual HEM.
- Migration notes: lifetimes above 12 h refused; grammar refusals.
- Unit: grammar vectors, set cache with an injected clock, single flight for
  overlapping sets, lifetime refusal, uptime floor, eJWT array vector.
  Live (integration): a two-value set login serves both values with one
  token; wrong scope → 403; `exp − iat` of the default lifetime; a cached
  token of another scope serves an any-token call.
- Not on the simulator: the uptime clock (host clock) and drift —
  REQ-AUTH-009 `(M4B)`; REQ-AUTH-006 `(M4B)`. Size L.

**Definition of done**
- [x] Grammar check before any I/O; scope sets in eJWT, cache, login and prefetch; any-token posture; lifetime cap; uptime floor.
- [x] Operation-docs test accepts set and any-token scope lines.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [x] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
