---
id: REQ-AUTH-024
title: Mobile-app pairing step 2
status: verified
priority: must
revision: 5
source: start_point §5; https://github.com/KajtomatO/encedo-hem-c-api (ext/validate status texts, 2.0.0); user decision 2026-11-29 (firmware 1.3.x only; M3B cancelled; virtual HEM policy; standing approval); OAS 1133-1231, 1337-1344, 9758-9825 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-AUTH-005", "REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#53-mobile-approval", "ARCHITECTURE.md#6-protocol-bindings"]
---

# Mobile-app pairing step 2

The library SHALL provide a call for `POST /api/auth/ext/validate` that
submits the app's pairing reply and returns the new pairing's key id and
confirmation code.

**Rationale:** This is where the device stores the app's key, as a record
whose description is `EXTAID` plus the pairing id (OAS 1138-1142,
1158-1162). Introduced in M3. Revision 3 (M4, meaning change), from the
1.3.1 contract: (1) "already paired" is now 409, shared with "key storage
not ready or full" and the busy / uninitialised / self-test failure states
(OAS 1220-1222); 406 means only that storing the key failed (OAS 1217-1219)
— on 1.2.2 a full table and an already-paired app both answered 406
[C-SDK]; (2) there is no limit of 8 at this step: the device pairs any
number of apps, and `ext/request` seals the scope only for the first 8 it
finds (OAS 1164-1165, 1337-1344); (3) a 400 can come after the key was
stored (a low-order `epk` claim, OAS 1152-1156, 1198-1199), and a 500 can
come with the key stored (OAS 1227-1229), so those errors tell the caller
to check the `EXTAID` records; the library deletes nothing on its own, as
[C-SDK]. The (M3B) box is rewritten for a disposable virtual HEM with a
simulated authenticator and carried to M4B for a real phone. Re-approved:
user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{pid, reply}`; the scope used is `auth:ext:pair`; the
      result is `{kid, code}`.
- [x] A `pid` that does not decode to 32 bytes raises `HemValidationError`.
- [x] A 409 raises `HemDeviceStateError` naming "already paired, key storage
      full or not ready, or the device busy, uninitialised or in a
      self-test failure state"; a 406 raises `HemOperationFailedError`
      naming "storing the app's key failed" (rewritten 2026-11-29; was one
      406 naming a full table or an already-paired app). — STEP-M4A-200 (2026-11-29): `EXT_VALIDATE_MEANINGS` (`src/api/auth-api.ts`); `tests/unit/pairing-calls.test.ts`.
- [x] A 400 and a 500 raise errors whose message says the app key may
      already be stored and names the `EXTAID` key records to check. — STEP-M4A-200 (2026-11-29): `tests/unit/pairing-calls.test.ts`; live the 400 of a low-order `epk` claim (D-22: the virtual HEM stores nothing first).
- [x] The TSDoc no longer states a limit of 8 pairings; it says that only
      the first 8 pairings receive approval requests. — STEP-M4A-200 (2026-11-29): `tests/unit/ext-auth-docs.node.test.ts`.
- [x] Live on a disposable local virtual HEM (simulated authenticator): an app is
      paired, its record appears in the key list with an `EXTAID`
      description, pairing the same app key again raises
      `HemDeviceStateError`, and the record is deleted afterwards. Rewritten
      2026-11-29 from the (M3B) box "attended: a real phone is paired and
      appears in the key list" (M3B cancelled, user decision 2026-11-29). — STEP-M4A-200 (2026-11-29): `tests/disposable/40-ext-authenticator.test.ts`, run 20261129T160017Z, hem-playground f475f49, both policy legs: the record listed with the description `EXTAID` + pid and the `EHEMTEST` label, the same app key again → `HemDeviceStateError` 409 with no second record, the record deleted in teardown.
- [ ] (M4B) attended, physical 1.3.1 device: a real phone is paired and
      appears in the key list — carried from M3B — user decision 2026-11-29. —
      STEP-M4B-010: not run, the phone already paired with the unit was used
      and no new pairing was made; a new pairing is carried to a future unit
      that may be wiped by the user decision of 2026-12-05, confirmed
      2026-12-07; 1.0.0 is not blocked.
