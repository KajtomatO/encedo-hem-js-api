---
id: REQ-AUTH-008
title: Re-authentication after a 401
status: needs-reverify
priority: must
revision: 6
source: start_point G11; user decision 2026-11-29 (firmware 1.3.x only; standing approval); OAS 204-221, 709-711 (ref/api/hem-api-1.3.1.yaml); https://github.com/KajtomatO/encedo-hem-c-api (set-aware 401 retry, 2.0.0)
depends_on: ["REQ-AUTH-004", "REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#52-session-behaviour"]
---

# Re-authentication after a 401

When an authenticated call is answered with 401, the session SHALL discard
the cache entry whose token was sent, obtain a new token for that entry's
scope set and repeat the call exactly once.

**Rationale:** Tokens are signed with a per-boot session key, so every token
dies when the device reboots or is remotely locked (check-in action `L`
regenerates the session key, OAS 216-221). The client cannot see either
coming; the 401 is how it finds out. Introduced in M1. Revision 5 (M4,
meaning change): with scope sets (REQ-AUTH-004) the rejected token belongs
to an entry that may serve several values; the whole entry is dropped and
its set is re-acquired, so a prefetched set comes back with one login (or
one approval), not one per member, as in [C-SDK] 2.0.0. After a remote
lock the user key itself is refused until power-up (OAS 709-711), so the
re-acquisition then fails with `HemUnauthenticatedError`. The M1B
evidence is from firmware 1.2.2.
Re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] A 401 followed by a 200 resolves the call; the request sequence is
      call, challenge, proof, call.
- [x] A second 401 raises `HemUnauthenticatedError`; there is no third
      attempt.
- [x] Only the entry whose token was rejected is discarded; entries for other
      sets stay (rewritten 2026-11-29; was "only the token of the affected
      scope"). — STEP-M4A-070 (2026-11-29): `tests/unit/scope-sets.test.ts`,
      `tests/unit/reauth.test.ts`.
- [x] A 401 on a call sent with the token of the set {`keymgmt:list`,
      `keymgmt:gen`} re-acquires that whole set in one login (the proof's
      `scope` claim is the set's array); a following call for the other member
      makes no login. — STEP-M4A-070 (2026-11-29):
      `tests/unit/scope-sets.test.ts`.
- [x] (M1B) attended: after the device is rebooted, the next call succeeds
      with no action by the caller — 2026-10-12: soft reboot by the user
      (C client `reboot`), device back after ~2 min; the next `keys.list` on
      the same client succeeded in 3.1 s with exactly one new login (the
      old token's 401, then one check-in because the reboot had cleared the
      clock) (tests/attended/power-cycle.test.ts). Firmware 1.2.2 evidence.
- [x] Live on a disposable local virtual HEM: after `system.reboot()` on a
      module the run created, the next call on the same client succeeds with
      exactly one new login. — STEP-M4A-070 (2026-11-29):
      `tests/disposable/30-reboot.test.ts`, run 20261129T055827Z,
      hem-playground f475f49, both policy legs: a client logged in before the
      reboot made exactly one new proof and no check-in on its next call.
