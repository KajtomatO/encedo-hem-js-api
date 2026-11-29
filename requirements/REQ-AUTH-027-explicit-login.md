---
id: REQ-AUTH-027
title: Explicit login reporting the session
status: needs-reverify
priority: should
revision: 4
source: user decision 2026-10-12 (STEP-M1B-130, surface changes before 0.1.0); https://github.com/KajtomatO/encedo-hem-c-api (its session engine exposes no token either; its prefetch call, 2.0.0); approved by the user 2026-10-12; user decision 2026-11-29 (firmware 1.3.x only; breaking changes allowed in 1.0.0; standing approval); OAS 228, 263-268 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-AUTH-001", "REQ-AUTH-004", "REQ-AUTH-010", "REQ-AUTH-028", "REQ-AUTH-029"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#4-public-api--conventions"]
---

# Explicit login reporting the session

The client SHALL provide `auth.login(scope)`, taking one scope value or a
set of 1..8 values, which obtains the token for it (or reuses a cached one
that covers it) and resolves with the scope, the granted role and the
expiry, never with the token.

**Rationale:** Logins happen implicitly at the first operation that needs
them. A server that starts up wants to know whether its credentials work,
and what the device granted, before it serves traffic — without performing
a key operation to find out (the health check deliberately makes no
authenticated call). The token itself stays out of reach (D12,
REQ-API-009). Introduced in M1B. Revision 3 (M4, meaning change): firmware
1.3.1 issues one token for up to 8 scope values (OAS 228, 263-268), so
`auth.login` also takes a set and becomes the library's prefetch: one login
— or one approval in mobile mode — seeds the cache for every member
(REQ-AUTH-029), as the prefetch call of [C-SDK] 2.0.0 does. A separate
prefetch call would duplicate it. Re-approved: user decision 2026-11-29
(standing approval).

**Acceptance criteria:**
- [x] The result is `{ scope, role, expiresAt }` (`expiresAt` in Unix
      seconds, from the token's `exp` claim) and has no field holding the
      token.
- [x] A valid cached token for the scope is reused without a request.
- [x] Given a set, one login is performed for the whole set; the result's
      `scope` lists the set's values in the caller's order; a second call with
      the same set in another order, or with one of its members, makes no
      request. — STEP-M4A-070 (2026-11-29): `tests/unit/scope-sets.test.ts`.
- [x] A scope or set that fails REQ-AUTH-028 raises `HemValidationError` with
      no request. — STEP-M4A-070 (2026-11-29):
      `tests/unit/scope-sets.test.ts`.
- [x] In mobile-login mode the token is obtained through approval
      (REQ-AUTH-019).
- [x] Failures are those of the login itself (for example
      `HemUnauthenticatedError` for a wrong passphrase).
- [x] (M1B) on the test device, `auth.login('keymgmt:list')` reports the
      user role and an expiry about 8 hours ahead — 2026-10-20 [device]:
      `{ kind: "user" }`, expiry 28 799 s ahead; a second call made no
      request. Firmware 1.2.2 evidence.
- [x] Live on the local virtual HEM: `auth.login(['keymgmt:list',
      'keymgmt:search'])` reports the user role, and `keys.list` and
      `keys.search` then run with no further login. — STEP-M4A-070
      (2026-11-29): `tests/integration/scopes.test.ts`, run 20261129T055827Z,
      hem-playground f475f49, both policy legs: role user, one proof for the
      login and both calls.
