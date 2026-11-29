---
id: STEP-M4A-050
title: "Provisioning on 1.3.1: policy bits, cc_mode, optional genuine, 409 already initialised, field limits, RTC 403, post-init format busy"
milestone: M4A
implements: ["REQ-API-004", "REQ-API-012", "REQ-API-020", "REQ-AUTH-021", "REQ-AUTH-022", "REQ-AUTH-031", "REQ-TEST-004"]
traces:
  architecture: ["ARCHITECTURE.md#5-auth--session", "ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-020", "STEP-M4A-030", "STEP-M4A-040"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: null
---

**Goal:** `auth.initChallenge()` and `auth.provision()` initialise a 1.3.1 device with the caller's policy and `cc_mode`, report 403 (clock not set), 409 (already initialised or busy) and 406 (flash write failed) as documented, and tell the caller that a PPA formats its disks afterwards — so that the init helper of STEP-M4A-060 can be built on the SDK's own provisioning.

**Notes:**
- `GET /api/auth/init` [OAS] 852-918 and `POST /api/auth/init`
  [OAS] 920-1056. Check order: 403 RTC not set first [OAS] 863-864, 905,
  934; 409 already initialised [OAS] 908-911, 934-936; 406 = flash write
  failed, still uninitialised [OAS] 1035-1040. `genuine` is optional in
  the challenge (EPA may omit it) and `token` optional in the reply
  [OAS] 9686-9692. `cfg.policy` (`raw_ecdh_enabled`, `pubkey_in_search`,
  `pubkey_in_list`) is set only here, once [OAS] 380-384, 9655-9664;
  `cfg.cc_mode` 0..15 [OAS] 9649-9657; limits user/email 63, hostname 55,
  origin 127 bytes [OAS] 9572-9605; `storage_mode` enum 80/81/83/160/161/163
  [OAS] 9626-9633; `csr` is base64 DER [OAS] 9693-9697 (bytes at the
  surface, REQ-API-004). PPA formats its disks after the reply; every
  endpoint but status/version answers 409 meanwhile [OAS] 157-166, 966-967.
- `src/api/auth.ts` (specs: `genuine`, `token` not required),
  `src/api/auth-api.ts` (`ProvisionConfig.policy`, `ccMode`, byte limits,
  enum, TSDoc of 403/406/409 and the busy window), `src/auth/ejwt.ts` if
  the init claims change.
- REQ-TEST-004: provisioning stays reachable only through its dedicated
  call (REQ-API-012), and the grep-style unit checks
  (`tests/unit/destructive-calls.node.test.ts`, `harness.node.test.ts`)
  allow it only under `tests/attended/` and `tests/disposable/`.
- Migration notes: 406 → 409 for "already initialised", `genuine` optional.
- Unit: request shapes for both policies, limits, every status. Live: the
  init helper of STEP-M4A-060 is this call's live use (both legs); the
  disposable re-provision and the second-provision 409 are STEP-M4A-220.
- Not on the simulator: the `storage_mode` enum is not checked there
  (difference-log row); the physical provisioning is `(M4B)`
  (REQ-AUTH-021, 022, 031). Size M.

**Definition of done**
- [ ] Policy and `cc_mode` provisioned; all statuses mapped and documented; optional `genuine` and `token` tolerated.
- [ ] Destructive-call checks name `tests/disposable/` as an allowed place.
- [ ] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [ ] Live: exercised by the init helper of STEP-M4A-060 on both policy legs (the harness does not exist yet).
- [ ] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [ ] CHANGELOG `Unreleased` entry.
- [ ] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
