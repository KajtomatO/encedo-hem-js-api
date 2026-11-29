---
id: REQ-SYS-034
title: Token cache emptied after a lock check-in
status: verified
priority: must
revision: 2
source: user decision 2026-11-29 (standing approval; every non-DIAG operation bound); ref/api/hem-api-1.3.1.yaml (OAS 216-221 per-boot session key, 1914-1922 action `L`, 10295-10303 `status`)
depends_on: ["REQ-SYS-005", "REQ-AUTH-004"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#52-session-behaviour"]
---

# Token cache emptied after a lock check-in

When the device's check-in result reports the action `L`, the session SHALL
drop every cached token before the call returns.

**Rationale:** On firmware 1.3.1 the lock action generates a new session
key, so every issued token — local and from the external authenticator —
becomes invalid, and the user account is refused at login until the next
power-up [OAS] 216-221, 1914-1922. Keeping the dead tokens would cost one
401 round per cached scope before the caller learns this. The device reports
`L` in `status` also when `trusted_backend` is off and nothing ran
[OAS] 10295-10303; the library cannot tell the two cases apart without a
configuration read, and dropping the cache when nothing ran only costs a new
login, so it drops unconditionally. This rule was chosen by Claude under the
standing approval (user decision 2026-11-29) and is on the STEP-M4A-290
review list. The local virtual HEM
(https://github.com/encedo/hem-playground) does not run remote actions, so
the rule is unit-tested; the physical effect is not provoked on purpose (it
locks the unit until power-up). Introduced in M4.

**Acceptance criteria:**
- [x] Unit (substituted `fetch`): after `postCheckin` and after the
      one-call check-in return a result with `status` `L`, the token cache
      is empty and the next keyed operation performs a new login. — STEP-M4A-080 (2026-11-29): `tests/unit/checkin.test.ts` "a lock check-in empties the token cache".
- [x] Unit: a result with any other `status` (`OK`, `R`, `B`, `U`, `W`,
      `???`) leaves the cache unchanged. — STEP-M4A-080 (2026-11-29): `tests/unit/checkin.test.ts`.
- [x] The TSDoc of both check-in calls states this behaviour and its reason. — STEP-M4A-080 (2026-11-29): `SystemApi.postCheckin` / `checkin`.
