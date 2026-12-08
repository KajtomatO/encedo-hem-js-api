---
id: REQ-AUTH-006
title: Requested token lifetime
status: verified
priority: must
revision: 8
source: start_point G11; https://github.com/KajtomatO/encedo-hem-c-api; user decision 2026-11-29 (firmware 1.3.x only; standing approval); OAS 231, 484-489, 741-768, 9474-9493 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-AUTH-002", "REQ-API-005"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#11-risks--open-questions"]
---

# Requested token lifetime

The token lifetime requested at login SHALL default to 8 hours and be
configurable by the caller up to the device's cap of 12 hours (43 200
seconds).

The proof's `exp` claim is the local time plus the lifetime. It is not
limited by the challenge's own `exp`, which is only the informational
deadline (device clock plus 60 seconds) for submitting the proof; the nonce
window the device enforces is 120 seconds (OAS 9387-9389).

**Rationale:** The device copies the proof's `exp` into the token it issues,
at most 12 hours ahead (OAS 231, 9474-9482); without an `exp` it issues 5
minutes (OAS 9483-9485). Limiting the request to the challenge deadline, as
an earlier reference client did, yields short tokens and a login before
almost every call [C-SDK]. Introduced in M1. Revision 5 (M4, meaning
change): firmware 1.2.2 copied any requested expiry (7 days were observed
on the device, the M1B evidence below), firmware 1.3.1 caps it at 12 hours
(OAS 484-489). A larger configured lifetime would be cut silently, so it is
refused with `HemValidationError` before any request — Claude's choice
under the standing approval (user decision 2026-11-29 (standing approval)),
on the STEP-M4A-290 review list. The default of 8 hours is below the cap.
The cap counts from the device clock as it is before the login: with
`trusted_ts` off, a login whose `iat` is not the device time moves the
clock, so the issued token can live longer than 12 hours or be expired
when issued (OAS 741-768, 9480-9482); the documentation of the option says
so. Re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] By default `exp − iat` in the proof is 28 800.
- [x] A configured lifetime is used instead.
- [x] With a challenge whose `exp` is 60 seconds ahead, the proof still
      carries the full lifetime.
- [x] A lifetime that is zero, negative or not an integer raises
      `HemValidationError`.
- [x] A lifetime above 43 200 seconds raises `HemValidationError` with no
      request; 43 200 itself is accepted. — STEP-M4A-070 (2026-11-29):
      `tests/unit/scope-sets.test.ts`.
- [x] The TSDoc of the lifetime option states the 12-hour cap and the
      `trusted_ts`-off clock caveat (OAS 741-768), and no longer says the
      largest accepted value is unknown. — STEP-M4A-070 (2026-11-29):
      `HemClientOptions.tokenLifetimeSeconds`.
- [x] (M1B) the device issues a token of about 8 hours for the default —
      2026-10-09, clock synced first: `exp − iat` in the issued token was
      exactly 28 800; the device copies the requested `exp`. Firmware 1.2.2
      evidence.
- [x] (M1B) a lifetime above 8 hours is probed and the device's reaction
      recorded (ARCHITECTURE.md §11, risk 8) — 2026-10-09: 86 400 s
      requested → token issued for 86 400 s; 604 800 s requested → issued
      for 604 799 s. No cap was found up to 7 days; the device copies the
      requested expiry as given. A 90 s lifetime was copied as well.
      Firmware 1.2.2 evidence; superseded on 1.3.1 by the 12-hour cap.
- [x] Live on the local virtual HEM: with the default lifetime the issued
      token's `exp − iat` is 28 800; a raw login built past the client check
      with a lifetime of 86 400 seconds is issued a token of at most 43 200
      seconds; a difference from the contract is recorded in
      docs/FW-1.3.1-DIFFERENCES.md. — STEP-M4A-070 (2026-11-29), run
      20261129T055827Z, hem-playground f475f49, both policy legs: default `exp
      − iat` 28 800 (`tests/integration/login-session.test.ts`); a raw login
      for 86 400 s issued 43 200 s (`tests/integration/scopes.test.ts`); 43
      200 s through the client issued 43 200 s
      (`tests/integration/login-session.test.ts`); no difference from the
      contract.
- [x] (M4B) on the physical 1.3.1 device the default lifetime yields
      `exp − iat` = 28 800 in the issued token. — STEP-M4B-010, integration
      run 2026-12-05 (`tests/integration/login-session.test.ts`): `exp − iat`
      = 28 800 (`iat` 1796501757, `exp` 1796530557), `sub` `U`.
