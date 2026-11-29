---
id: STEP-M4A-240
title: "Defragmentation check and start"
milestone: M4A
implements: ["REQ-API-012", "REQ-API-013", "REQ-SYS-038", "REQ-SYS-039", "REQ-TEST-004"]
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#61-firmware-131-behaviours"]
depends_on: ["STEP-M4A-060", "STEP-M4A-070"]
evidence:
  commits: ["487f85f", "fe7b3a6", "a36b067", "1ed15b9", "7078565", "9b4bca8"]
  tests: ["verifies: REQ-SYS-038 (tests/unit/defrag.test.ts, tests/unit/defrag-docs.node.test.ts, tests/unit/conformance.test.ts, tests/integration/defrag-check.test.ts, tests/disposable/35-defrag.test.ts)", "verifies: REQ-SYS-039 (tests/unit/defrag.test.ts, tests/unit/defrag-docs.node.test.ts, tests/unit/conformance.test.ts, tests/disposable/35-defrag.test.ts)", "verifies: REQ-API-012 (tests/unit/destructive-calls.node.test.ts, tests/unit/defrag.test.ts, tests/unit/defrag-docs.node.test.ts)", "verifies: REQ-API-013 (tests/unit/defrag.test.ts, tests/unit/system-power.test.ts, tests/unit/conformance.test.ts, tests/unit/defrag-docs.node.test.ts, tests/disposable/35-defrag.test.ts)", "verifies: REQ-TEST-004 (tests/unit/harness.node.test.ts, tests/disposable/35-defrag.test.ts)", "verifies: REQ-API-002 (tests/unit/defrag.test.ts, tests/unit/error-docs.node.test.ts, tests/unit/defrag-docs.node.test.ts)"]
  notes: "Unit: npm run check on 2026-11-29 (after 487f85f): 174 files, 6704 tests passed (2 skipped, as before) in Node and headless Chromium.\n\nLive: EHEM_PLAYGROUND_SOURCE=<local clone> npm run live:local -- --policy both, run 20261129T205029Z, hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), Compose project hem-js on loopback port 18443: both legs PASSED — integration 25 files, 167 tests; disposable 10 files, 39 passed, 2 skipped (D-25, D-27); leak check clean; module torn down after each leg. Report: invalid/duplicates/broken 0, reserved idle, one create+delete moved keys 2->3->2 and deleted 11->12. Reclaim: 40 holes made the report reclaimable (deleted_size 9440), defragStart 202 started/acknowledged with the report, instant new boot (uptime 0, clock unset), one login with one check-in, the HMAC of a key from before unchanged, deleted 40->0 with the same keys; a second start 200 not started, no new login. New differences row D-30 (the simulator's report model; 409 with a report, 503, 500 and non-zero invalid/broken unit-only).\n\nImplementation: src/api/defrag.ts (SYSTEM_DEFRAG_CHECK / SYSTEM_DEFRAG_START, DefragReport, DefragReservedState, DefragStartResult, the report reader requiring the eleven fields), system.defragCheck / system.defragStart on SystemApi, HemDefragRefusedError in src/errors.ts (copyError keeps the report). COVERAGE rows of both operations bound; README section; CHANGELOG Unreleased entry. Surface snapshot updated: additions only (DefragReport, DefragReservedState, DefragStartResult, HemDefragRefusedError, SystemApi.defragCheck/defragStart), nothing removed, retyped or with a changed outcome, so no migration-notes entry.\n\nDecisions (on the STEP-M4A-290 review list): a new error class HemDefragRefusedError for the 409 with the report (a 409 whose JSON is not a whole report stays HemDeviceStateError); the defrag 503 stays HemRemoteLockError with a message naming both readings; a cut-off 200 keeps the tokens and resolves not started, a cut-off 202 started and acknowledged, a drop without a status started and not acknowledged; a 202 with a malformed report raises HemProtocolError after dropping the tokens; another 2xx raises HemProtocolError with the tokens dropped; the start's description carries restarts: true.\n\nREQ boxes ticked: REQ-API-012 (six named methods; check and start separate), REQ-API-013 (every restart operation incl. the reclaim start; the token-cache rule; the disposable live criterion), REQ-SYS-038 (all four non-M4B), REQ-SYS-039 (all five non-M4B). Not ticked: REQ-TEST-004 box 6 (location check) — defragStart is now in the checked list, but box 6 stays open on the scripts/m3b-cycle.mjs decision (STEP-M4A-050, review list). Trace matrix not regenerated in this step (reviewers next).\n\nReview (finalisation, 2026-11-29), three findings, all fixed in 7078565 / 9b4bca8: (1) a drop of the login before the start (challenge or proof, no token cached; in a browser always, since fetch gives no sent flag) resolved started: true and dropped the tokens although nothing was requested — now a drop counts only when the error belongs to the start request itself (error.operation), otherwise HemUnreachableError with the tokens kept; the same guard in the shared invokeRestart (reboot, shutdown, wipe, install, USB mode, ...), tests in tests/unit/defrag.test.ts and tests/unit/system-power.test.ts (both fail without the guard); listed in docs/MIGRATION-1.0.md (calls changed before 1.0.0), CHANGELOG and the STEP-M4A-290 review list. (2) a bodiless 409 of the start may also be the invalid refusal without an allocated report (OAS 4061-4062): added to the message, the TSDoc (@throws), the README, and the unit test. (3) the destructive-calls check of defragCheck was vacuous (no login reply): it now logs in and asserts that the check route is the only operation request. Final unit: npm run check on 2026-11-29 (after 9b4bca8): 174 files, 6712 tests passed, 2 skipped, Node and headless Chromium. Final live: npm run live:local -- --policy both, run 20261129T212141Z, hem-playground pin f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c), project hem-js, port 18443: PASSED — per leg integration 25 files / 167 tests, disposable 10 files / 39 passed, 2 skipped; leak check clean; module torn down after each leg. Surface snapshot unchanged by the fixes. Trace matrix regenerated at done."
reopened: []
cancelled: null
---

**Goal:** `system.defragCheck()` returns the key-storage reclaim report, and `system.defragStart()` requests the reclaim, treats the 202 and the following restart as success, drops the token cache, and reports a 409 with its report and a 503 as "retry later".

**Notes:**
- `GET /api/system/defrag/check` [OAS] 3946-4015 (report
  `SystemOpsDefragReport` 11169-11216; 503 "no RAM now" 4008-4014);
  `GET /api/system/defrag/start` [OAS] 4016-4120 (202, then a restart;
  409 carries the JSON report; 503 4116-4120). Append-only storage
  [OAS] 524-529; a restart kills every bearer [OAS] 216-221.
- `src/api/system.ts` / `src/api/core.ts`: `defragCheck`, `defragStart`
  (dedicated call, REQ-API-012) on a restart helper like `invokeRestart`
  that accepts 202 and a dropped connection (REQ-API-013) and empties the
  token cache; typed access to the 409 report (`error.body`).
- Unit: report parsing, 202 and drop, 409 and 503. Live (integration):
  check after creating and deleting test keys. Live (disposable,
  REQ-TEST-004): start → the module restarts → a login through the clock
  recovery → keys created before still usable.
- Not on the simulator: 503, 500, a 409 with a report, non-zero invalid/
  broken counters — difference-log rows. `(M4B)`: REQ-SYS-038, 039. Size M.

**Definition of done**
- [x] Both calls bound; the restart treated as success; cache dropped; 409/503 semantics documented.
- [x] Unit tests tagged `verifies:` for the REQs above pass in Node 24 and Chromium (`npm run check`).
- [x] Live tests pass against a fresh local virtual HEM (`npm run test:integration` and `npm run test:disposable`), on both policy legs where the policy matters (STEP-M4A-060 harness).
- [x] Public-surface snapshot updated (`npm run surface:update`); every removed, retyped or changed-outcome entry is listed in the migration notes (REQ-API-016).
- [x] CHANGELOG `Unreleased` entry.
- [x] `implements:` / `verifies:` tags for the REQs above; the non-`(M4B)` acceptance boxes this step closes are ticked in the REQ files (revision bumped); trace matrix regenerated (REQUIREMENTS-MANAGEMENT.md §4.3).
