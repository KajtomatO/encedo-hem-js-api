---
id: STEP-M4A-070
title: "Scopes and session 1.3.1: scope grammar, scope sets in eJWT, cache and prefetch, any-valid-token posture, lifetime cap, uptime-clock challenge, RTC rules"
milestone: M4A
implements: ["REQ-API-007", "REQ-AUTH-002", "REQ-AUTH-004", "REQ-AUTH-005", "REQ-AUTH-006", "REQ-AUTH-007", "REQ-AUTH-008", "REQ-AUTH-009", "REQ-AUTH-010", "REQ-AUTH-011", "REQ-AUTH-012", "REQ-AUTH-013", "REQ-AUTH-027", "REQ-AUTH-028", "REQ-AUTH-029", "REQ-AUTH-030", "REQ-SYS-037"]
traces:
  architecture: ["ARCHITECTURE.md#5-auth--session", "ARCHITECTURE.md#51-passphrase-login", "ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#4-public-api--conventions"]
depends_on: ["STEP-M4A-060"]
evidence:
  commits: []
  tests: []
  notes: null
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
- [ ] Grammar check before any I/O; scope sets in eJWT, cache, login and prefetch; any-token posture; lifetime cap; uptime floor.
- [ ] Operation-docs test accepts set and any-token scope lines.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live tests pass against a fresh local virtual HEM (`npm run test:integration`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
