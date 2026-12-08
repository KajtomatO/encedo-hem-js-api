---
id: STEP-M4B-050
title: "tests/integration/scopes.test.ts: a DEBUG build issues storage:disk2, any other build refuses it with 400 (difference D-32)"
milestone: M4B
implements: ["REQ-AUTH-028"]
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-290"]
evidence:
  commits: ["de162f0"]
  tests: ["verifies: REQ-AUTH-028 (tests/integration/scopes.test.ts, local virtual HEM 2026-12-08, run 20261208T132812Z, both policy legs: 400 branch, fwv Encedo nGINE FW v1.3.1-sim; integration 170/170 and disposable 42 passed, 2 skipped, per leg)", "verifies: REQ-AUTH-028 (tests/integration/scopes.test.ts, physical unit 2026-12-08, started by the user's go: 5/5; DEBUG branch, fwv Encedo nGINE FW v1.3.1-DIAG-DEBUG, storage:disk2 issued a token, the nine-value array refused with 400)"]
  notes: >-
    The case reads `system.version()` once and branches on `fwv` carrying
    `-DEBUG`; on the local virtual HEM it took the release-or-simulator
    branch and both raw logins were refused with 400 on both legs.
    `npm run check` green before and after the change (183 files, 7291
    tests, 2 skipped), surface unchanged.
    D-32's effect column now reads `adapted:`; the CHANGELOG bullet is in
    `### Fixes from the physical run (milestone M4B)` of the 1.0.0 entry.
    The DEBUG branch passed on the physical unit on 2026-12-08 in a run
    the user started (go of 2026-12-08); the token was not used.
reopened: []
cancelled: null
---

**Goal:** `tests/integration/scopes.test.ts` passes on the physical unit's DEBUG build and on every other build: when the device's firmware string carries `-DEBUG` the raw `storage:disk2` login is expected to be issued a token, as the contract says for a DEBUG build; on any other build it still asserts the 400 refusal.

**Notes:**
- Found during STEP-M4B-010: the integration suite on the physical unit
  (firmware `Encedo nGINE FW v1.3.1-DIAG-DEBUG`), run of 2026-12-05 — 26
  files, 169 of 170 tests passed; the one failure was the case "the device
  refuses the raw logins the client grammar refuses: `storage:disk2` and a
  nine-value array, each with 400": the unit issued a token for the raw
  `storage:disk2` login. That is the contract for a DEBUG build, not a
  library defect: DEBUG is an R&D build, not a release image [OAS] 35;
  `storage:disk<N>` names disk 0 or 1, and 0 to 2 in a DEBUG build
  [OAS] 287; disk 2, the internal volume, exists in DEBUG builds only
  [OAS] 7821; the scope value allows `storage:disk2` only in a DEBUG
  build [OAS] 9206-9207. The test assumed a release build. Difference-log
  row D-32 (`docs/FW-1.3.1-DIFFERENCES.md`) records it; its effect column
  names this fix as not yet done.
- User decision 2026-12-07: a fix step makes the test accept
  `storage:disk2` when the firmware string carries `-DEBUG`, naming
  difference-log row D-32, and the release-build refusal is carried to a
  release image.
- Change (test only, no library change): the case reads
  `system.version()` once and branches on `fwv` containing `-DEBUG`.
  DEBUG build: the raw `storage:disk2` login returns a token whose `scope`
  claim is `storage:disk2`; the token is not used (no unlock is sent), so
  nothing on the unit changes beyond the consumed challenge and the
  login's audit record: a successful login is audit-logged as
  `LOG_TYPE_AUTH_SUCCESS_INTERNAL` with the role and the scope values
  [OAS] 779, 803. Any other
  build: `HemBadRequestError` with status 400, as now. On every build the
  nine-value array is still refused with 400, and the client still refuses
  both values before any request (`HemValidationError`, REQ-AUTH-028). The
  run log line (`[scopes]`) records `fwv` and which branch ran; the case
  title and a comment name D-32 and [OAS] 35, 287, 7821, 9206-9207.
- REQs: REQ-AUTH-028 is the REQ the case verifies (`// verifies:
  REQ-AUTH-028`); its live criterion is stated for the local virtual HEM,
  which reports `v1.3.1-sim` (not a DEBUG build), so the 400 branch still
  settles it unchanged. No REQ edit and no §6.1 change; REQ-AUTH-028 keeps
  its status. STEP-M4A-070 (done) is not reopened; this step carries the
  rework.
- Not settled by this step: the 400 of a release build on hardware — the
  unit has no release image; it stays carried to a release image by the
  user decision of 2026-12-07 (D-32).
- Difference log: D-32's effect column becomes
  `adapted: tests/integration/scopes.test.ts — a DEBUG build is expected to
  issue the token, any other build to refuse it with 400`.
- CHANGELOG target: `CHANGELOG.md` has no `Unreleased` heading; the 1.0.0
  entry (`## 1.0.0 — release candidate 1.0.0-rc.1 (2026-11-30)`) is the
  unreleased one, so it is the `Unreleased` list STEP-M4B-010's DoD names.
  This fix is one bullet ("**Tests — `storage:disk2` on a DEBUG build** (no
  library change)") in a subsection
  `### Fixes from the physical run (milestone M4B)` of that entry, after
  the `### Firmware 1.3.1 (milestone M4)` list and before
  `### Milestone M3, the full specification`; whichever of STEP-M4B-030,
  STEP-M4B-040 and STEP-M4B-050 lands first creates the subsection.
- Runs: the local virtual HEM (`npm run live:local`, both policy legs)
  exercises the 400 branch. The DEBUG branch runs only on the physical
  unit, as part of STEP-M4B-010's attended sequence, when the user says
  go — never automatically. Public surface unchanged. Size S.

**Definition of done**
- [x] `tests/integration/scopes.test.ts` expects a token with scope `storage:disk2` when `fwv` carries `-DEBUG` and 400 on any other build; the nine-value 400 and the client refusals hold on every build; the case names D-32 and [OAS] 35, 287, 7821, 9206-9207.
- [x] The case passes on a fresh local virtual HEM, both policy legs (400 branch), run quoted in the evidence; the DEBUG branch passes on the physical unit in a run the user started, run quoted in the evidence.
- [x] D-32's effect column reads `adapted:` with this test; the release-build refusal stays carried to a release image (user decision 2026-12-07).
- [x] `npm run check` green with the surface unchanged; the CHANGELOG bullet in `### Fixes from the physical run (milestone M4B)` of the 1.0.0 entry, as named in the notes; trace matrix regenerated.
