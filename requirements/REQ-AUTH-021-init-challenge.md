---
id: REQ-AUTH-021
title: Provisioning challenge
status: verified
priority: must
revision: 6
source: start_point §5; user decision 2026-11-29 (firmware 1.3.x only; breaking changes allowed in 1.0.0; M3B cancelled; standing approval); OAS 852-918, 9228-9235, 9408-9433 (ref/api/hem-api-1.3.1.yaml); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#5-auth--session"]
---

# Provisioning challenge

The library SHALL provide a call for `GET /api/auth/init` that returns the
provisioning challenge of a factory-fresh device.

**Rationale:** Provisioning starts with this challenge, which exists only
while the device is uninitialised (OAS 852-881). Introduced in M3.
Revision 3 (M4, meaning change), from the 1.3.1 contract: (1) "already
initialised" is now 409 (was 406), shared with "busy" and the self-test
failure state (OAS 863-864, 909-911); (2) `genuine` is no longer required:
a PPA always sends it but sends an empty string when the secure element
fails, and an EPA sends it only when it holds a bootstrap attestation key
(OAS 869-875, 9408-9428), so the result's `genuine` becomes optional — a
breaking type change, allowed in 1.0.0 (user decision 2026-11-29); (3) the
403 still means the clock is not set, now always required here (OAS
863-864, 903-905). The (M3B) box is rewritten for a disposable virtual HEM
and carried to M4B for the physical unit. Re-approved: user decision
2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The result contains `exp`, `spk`, `jti` and `eid`, plus `genuine` when
      the device sends it (an empty string is passed on unchanged); a reply
      without `genuine` is no error; no `Authorization` header is sent
      (rewritten 2026-11-29; `genuine` was required) — STEP-M4A-050 (2026-11-29):
      `AUTH_INIT_CHALLENGE.required` without `genuine`, `InitChallenge.genuine`
      optional; `tests/unit/provisioning.test.ts` (absent, empty, wrong type,
      the four required fields, no `Authorization` also with cached tokens).
- [x] A 409 raises `HemDeviceStateError` stating "already initialised, busy
      or in a self-test failure state"; a 403 (clock not set) raises
      `HemForbiddenError` stating that a check-in is needed (rewritten
      2026-11-29; "already initialised" was a 406) — STEP-M4A-050 (2026-11-29):
      `initError` in `src/api/auth-api.ts`; `tests/unit/provisioning.test.ts`
      (409 and 403 of the challenge, also inside `auth.provision`).
- [x] Live on a disposable local virtual HEM: on a module the run created, the
      challenge is refused with 403 before a check-in and obtained after it;
      on the same module after provisioning it is refused with
      `HemDeviceStateError`. Rewritten 2026-11-29 from the (M3B) box
      "attended, and only if the user chooses to wipe and provision a
      device: the challenge is obtained from a factory-fresh device" (M3B
      cancelled, user decision 2026-11-29). — STEP-M4A-060 (2026-11-29): init helper on each fresh module and `tests/disposable/10-wipe-reinit.test.ts` after the wipe (baseline run 20261129T045940Z, hem-playground f475f49, both policy legs): HemForbiddenError 403 before the check-in, the challenge (eid, spk, jti, exp, genuine) after it, HemDeviceStateError 409 at the challenge of a second provisioning.
- [ ] (M4B) attended, physical 1.3.1 device after its upgrade and wipe: the
      challenge is obtained and carries a non-empty `genuine` token —
      carried from M3B — user decision 2026-11-29. — STEP-M4B-010: not run,
      the unit was already provisioned and the step made no wipe; needs a
      unit in factory state; carried to a future unit that may be wiped by
      the user decision of 2026-12-05, confirmed 2026-12-07; 1.0.0 is not
      blocked.
